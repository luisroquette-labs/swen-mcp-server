import { readFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';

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
const configuredEndpoints = snippets.map((snippet) => JSON.parse(snippet ?? 'null')?.mcpServers?.['swen-ai']?.url);
if ([directEndpoint, ...configuredEndpoints].some((endpoint) => endpoint !== 'https://specs.ia.br/api/mcp')) {
  throw new Error('Public MCP setup must target the current Specs endpoint');
}
await Promise.all(refs.map((ref) => access(resolve(root, ref))));
console.log(`Site validation passed: one H1, ${ids.length} unique IDs, three console tabs, exact ranking field, no missing assets`);
