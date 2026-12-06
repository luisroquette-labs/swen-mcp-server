import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

const root = resolve(import.meta.dirname, '..');
const html = await readFile(resolve(root, 'index.html'), 'utf8');
const readme = await readFile(resolve(root, 'README.md'), 'utf8');
const h1Count = (html.match(/<h1\b/g) || []).length;
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
const tabs = (html.match(/role="tab"/g) || []).length;
const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
  .map((match) => match[1].split('?', 1)[0])
  .filter((ref) => ref && !/^(?:#|https?:|data:|mailto:)/.test(ref));

if (h1Count !== 1) throw new Error(`Expected one H1, found ${h1Count}`);
if (ids.length !== new Set(ids).size) throw new Error('Duplicate IDs found');
if (tabs !== 3) throw new Error(`Expected three console tabs, found ${tabs}`);
if (!html.includes('"rank": 1') || html.includes('"position": 1')) throw new Error('Ranking sample does not match the public contract');
if (html.match(/<link rel="canonical" href="([^"]+)">/)?.[1] !== 'https://luisroquette-labs.github.io/swen-mcp-server/' || html.includes('cfgauss-ai')) throw new Error('Site still points to the previous GitHub owner');
const snippets = [
  html.match(/<code data-config>([\s\S]*?)<\/code>/)?.[1],
  readme.match(/```json\r?\n([\s\S]*?)\r?\n```/)?.[1],
];
const directEndpoint = readme.match(/^```\r?\n([^\r\n]+)\r?\n```$/m)?.[1];
const configuredEndpoints = snippets.map((snippet) => JSON.parse(snippet ?? 'null')?.mcpServers?.specs?.url);
if ([directEndpoint, ...configuredEndpoints].some((endpoint) => endpoint !== 'https://specs.ia.br/api/mcp')) {
  throw new Error('Public MCP setup must use the specs alias and target the current Specs endpoint');
}
await Promise.all(refs.map((ref) => access(resolve(root, ref))));
const toolsAndInputs = {
  get_intelligence_ranking: ['limit'],
  get_model: ['slug'],
  get_news_article: ['slug'],
  list_ai_models: ['limit', 'offset'],
  list_tutorials: ['limit', 'offset'],
  search_news: ['category', 'limit', 'offset'],
  search_tools: ['limit', 'offset'],
};
const fixtureOrigin = 'https://specs-reference.test';
const rows = new Map([
  ['/rest/v1/noticias', [{ slug: 'materia', titulo: 'Matéria de teste' }]],
  ['/rest/v1/ai_models', [{ id: 'model-1', slug: 'modelo', nome: 'Modelo', empresa: 'Empresa' }]],
  ['/rest/v1/ai_benchmarks', [{ model_id: 'model-1', score: 1 }]],
]);
process.env.NEXT_PUBLIC_SUPABASE_URL = fixtureOrigin;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fixture';
const { createMcpServer } = await import('../src/lib/api-v1/mcp-server.ts');
const originalFetch = globalThis.fetch;
const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
const client = new Client({ name: 'specs-reference-check', version: '1.0.0' });
const server = createMcpServer();
try {
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    assert.equal(url.origin, fixtureOrigin);
    assert.ok(rows.has(url.pathname), `Unexpected fixture request: ${url.pathname}`);
    return Response.json(rows.get(url.pathname));
  };
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  assert.deepEqual(client.getServerVersion(), { name: 'swen-ai', title: 'Specs', version: '1.0.0' });
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(({ name }) => name).sort(), Object.keys(toolsAndInputs));
  for (const { name, description, inputSchema } of tools) {
    assert.ok(!/swen\.ai|swen\.ia\.br/i.test(description ?? ''));
    assert.equal(inputSchema.type, 'object');
    assert.deepEqual(Object.keys(inputSchema.properties).sort(), toolsAndInputs[name]);
    assert.deepEqual(inputSchema.required ?? [], toolsAndInputs[name].includes('slug') ? ['slug'] : []);
  }
  const news = await client.callTool({ name: 'search_news', arguments: { limit: 1 } });
  const ranking = await client.callTool({ name: 'get_intelligence_ranking', arguments: { limit: 1 } });
  assert.ok(!news.isError && !ranking.isError);
  assert.equal(JSON.parse(news.content[0].text)[0].url, 'https://specs.ia.br/noticia/materia');
  assert.equal(JSON.parse(ranking.content[0].text).ranking[0].url, 'https://specs.ia.br/benchmark/modelo');
} finally {
  globalThis.fetch = originalFetch;
  await client.close();
  await server.close();
}
console.log(`Site validation passed: one H1, ${ids.length} unique IDs, three console tabs, exact ranking field, no missing assets`);
