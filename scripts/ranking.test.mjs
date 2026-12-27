import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

const origin = 'https://specs-reference.test'
process.env.NEXT_PUBLIC_SUPABASE_URL = origin
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fixture'
const { fetchRankingAAData } = await import('../src/lib/ranking/fetch-aa.ts')
const { createMcpServer } = await import('../src/lib/api-v1/mcp-server.ts')
const { fetchIntelligenceRanking } = await import('../src/lib/api-v1/fetchers.ts')

async function withFetch(respond, run) {
  const original = globalThis.fetch
  const originalError = console.error
  const requests = []
  const errors = []
  console.error = (...args) => errors.push(args)
  globalThis.fetch = async (input) => {
    const url = new URL(input)
    assert.equal(url.origin, origin)
    requests.push(url)
    return respond(url)
  }
  try {
    return { result: await run(), requests, errors }
  } finally {
    globalThis.fetch = original
    console.error = originalError
  }
}

const table = (url) => url.pathname.split('/').at(-1)
const isSyncRead = (url) => url.searchParams.get('select') === 'updated_at'

const models = [
  { id: 'm1', slug: 'alfa', nome: 'Empresa: Alfa', empresa: 'Empresa', tipo: 'texto', velocidade_tokens_s: 10, preco_input_1m: 2 },
  { id: 'm2', slug: 'beta', nome: 'Beta', empresa: 'Empresa', tipo: 'texto', velocidade_tokens_s: 20, preco_input_1m: 1 },
  { id: 'm3', slug: 'video', nome: 'Video', empresa: 'Empresa', tipo: 'video' },
]

test('fetchRankingAAData reads ai_models once and keeps the same result', async () => {
  const { result, requests } = await withFetch((url) => {
    if (table(url) === 'ai_models') return Response.json(models)
    if (isSyncRead(url)) return Response.json([{ updated_at: '2026-01-02T00:00:00Z' }])
    return Response.json([{ model_id: 'm1', score: 5 }, { model_id: 'm2', score: 9 }])
  }, () => fetchRankingAAData())

  assert.equal(requests.filter((url) => table(url) === 'ai_models').length, 1)
  assert.deepEqual(result.topIntelligence.map(({ slug, nome, score }) => [slug, nome, score]), [['beta', 'Beta', 9], ['alfa', 'Alfa', 5]])
  assert.deepEqual(result.topSpeed.map(({ slug }) => slug), ['beta', 'alfa'])
  assert.deepEqual(result.topCheapest.map(({ slug }) => slug), ['beta', 'alfa'])
  assert.equal(result.totalModels, 3)
  assert.equal(result.totalActiveLLMs, 2)
  assert.equal(result.lastSyncDate, '2026-01-02T00:00:00Z')
  assert.equal(result.lastSyncUnavailable, false)
})

const toolArguments = {
  search_news: {},
  list_ai_models: {},
  search_tools: {},
  list_tutorials: {},
  get_intelligence_ranking: {},
  get_news_article: { slug: 'x' },
  get_model: { slug: 'x' },
}

async function callTool(name) {
  const server = createMcpServer()
  const client = new Client({ name: 'data-failure-check', version: '1.0.0' })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  try {
    await server.connect(serverTransport)
    await client.connect(clientTransport)
    const { isError, content } = await client.callTool({ name, arguments: toolArguments[name] })
    return { isError: Boolean(isError), text: content[0].text }
  } finally {
    await client.close()
    await server.close()
  }
}

const failures = {
  'HTTP 500': () => Response.json({ message: 'internal detail' }, { status: 500 }),
  network: () => { throw new TypeError('internal detail') },
  'invalid JSON': () => new Response('<html>internal detail</html>'),
}

for (const [failure, respond] of Object.entries(failures)) {
  test(`every MCP tool reports a data source failure: ${failure}`, async () => {
    for (const name of Object.keys(toolArguments)) {
      const { result, errors } = await withFetch(respond, () => callTool(name))
      assert.deepEqual(result, { isError: true, text: 'Data source temporarily unavailable. Please try again shortly.' }, name)
      assert.ok(errors.length > 0, name)
    }
  })
}

test('an empty source and a page past the end stay valid empty lists', async () => {
  for (const respond of [() => Response.json([]), () => new Response(null, { status: 416 })]) {
    for (const name of ['search_news', 'list_ai_models', 'search_tools', 'list_tutorials']) {
      const { result } = await withFetch(respond, () => callTool(name))
      assert.deepEqual(result, { isError: false, text: '[]' }, name)
    }
  }
})

for (const [failure, respond] of Object.entries(failures)) {
  test(`a failed sync date read is reported without dropping the ranking: ${failure}`, async () => {
    const { result, errors } = await withFetch((url) => {
      if (table(url) === 'ai_models') return Response.json(models)
      if (isSyncRead(url)) return respond()
      return Response.json([{ model_id: 'm1', score: 5 }])
    }, () => fetchRankingAAData())
    assert.equal(result.lastSyncUnavailable, true)
    assert.equal(result.lastSyncDate, null)
    assert.equal(result.topIntelligence.length, 1)
    assert.equal(errors.length, 1)
  })
}

const SERVER_ROW_CAP = 1000

function duplicateHeavySource(variants, families) {
  const variantModels = Array.from({ length: variants }, (_, i) => ({ id: `v${i}`, slug: `alfa-${i}`, nome: `Alfa (${i})`, empresa: 'Empresa', tipo: 'texto' }))
  const familyModels = Array.from({ length: families }, (_, i) => ({ id: `f${i}`, slug: `familia-${i}`, nome: `Familia ${i}`, empresa: 'Empresa', tipo: 'texto' }))
  const allModels = [...variantModels, ...familyModels]
  const scores = allModels.map(({ id }, i) => ({ model_id: id, score: 5000 - i }))
  return (url) => {
    if (isSyncRead(url)) return Response.json([])
    const offset = Number(url.searchParams.get('offset') ?? 0)
    const limit = Math.min(SERVER_ROW_CAP, Number(url.searchParams.get('limit')))
    const rows = table(url) === 'ai_models' ? allModels : scores
    return Response.json(rows.slice(offset, offset + limit))
  }
}

const expectedSlugs = (size) => ['alfa-0', ...Array.from({ length: size - 1 }, (_, i) => `familia-${i}`)]

test('fetchRankingAAData fills every list when duplicates dominate the top scores', async () => {
  const { result } = await withFetch(duplicateHeavySource(1200, 40), () => fetchRankingAAData())
  assert.deepEqual(result.topIntelligence.map(({ slug }) => slug), expectedSlugs(12))
  assert.deepEqual(result.topIntelligenceFull.map(({ slug }) => slug), expectedSlugs(30))
  assert.deepEqual(result.topCoding.map(({ slug }) => slug), expectedSlugs(25))
  assert.deepEqual(result.topElo.map(({ slug }) => slug), expectedSlugs(15))
})

test('fetchIntelligenceRanking fills the requested limit past the first 1000 rows', async () => {
  const { result } = await withFetch(duplicateHeavySource(1200, 40), () => fetchIntelligenceRanking(30))
  assert.deepEqual(result.map(({ slug }) => slug), expectedSlugs(30))
})

test('fetchIntelligenceRanking returns every family when there are fewer than requested', async () => {
  const { result } = await withFetch(duplicateHeavySource(5, 3), () => fetchIntelligenceRanking(30))
  assert.deepEqual(result.map(({ slug }) => slug), expectedSlugs(4))
})

test('a read that lands exactly on the page size asks for one more page and stops', async () => {
  const { result, requests } = await withFetch(duplicateHeavySource(990, 10), () => fetchIntelligenceRanking(11))
  assert.deepEqual(result.map(({ slug }) => slug), expectedSlugs(11))
  assert.equal(requests.length, 4)
})
