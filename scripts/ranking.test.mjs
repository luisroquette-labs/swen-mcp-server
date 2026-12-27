import assert from 'node:assert/strict'
import { test } from 'node:test'

const origin = 'https://specs-reference.test'
process.env.NEXT_PUBLIC_SUPABASE_URL = origin
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fixture'
const { fetchRankingAAData } = await import('../src/lib/ranking/fetch-aa.ts')

async function withFetch(respond, run) {
  const original = globalThis.fetch
  const requests = []
  globalThis.fetch = async (input) => {
    const url = new URL(input)
    assert.equal(url.origin, origin)
    requests.push(url)
    return respond(url)
  }
  try {
    return { result: await run(), requests }
  } finally {
    globalThis.fetch = original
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
})
