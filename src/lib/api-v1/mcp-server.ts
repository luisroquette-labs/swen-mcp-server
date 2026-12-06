import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import {
  fetchNewsList,
  fetchNewsBySlug,
  fetchModelsList,
  fetchModelBySlug,
  fetchToolsList,
  fetchTutorialsList,
  fetchIntelligenceRanking,
} from './fetchers'
import { toNewsItem, toModelItem, toToolItem, toTutorialItem, toRankingItem } from './mappers'

function textResult(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] }
}

function errorResult(message: string) {
  return { content: [{ type: 'text' as const, text: JSON.stringify({ error: message }, null, 2) }], isError: true }
}

export function createMcpServer(): McpServer {
  const server = new McpServer({ name: 'swen-ai', title: 'Specs', version: '1.0.0' })

  server.registerTool(
    'search_news',
    {
      title: 'Search AI News',
      description: 'List recent AI news from Specs, the Brazilian AI news portal. Returns the summary and canonical link.',
      inputSchema: {
        limit: z.number().int().min(1).max(50).optional().describe('Max results (default 20)'),
        offset: z.number().int().min(0).optional().describe('Pagination offset (default 0)'),
        category: z.string().optional().describe('Filter by category, e.g. "Inteligência Artificial"'),
      },
    },
    async ({ limit, offset, category }) => {
      const rows = await fetchNewsList({ limit: limit ?? 20, offset: offset ?? 0, category })
      return textResult(rows.map(toNewsItem))
    },
  )

  server.registerTool(
    'get_news_article',
    {
      title: 'Get AI News Article',
      description: 'Get a single AI news article by slug.',
      inputSchema: { slug: z.string().min(1).describe('Article slug') },
    },
    async ({ slug }) => {
      const row = await fetchNewsBySlug(slug)
      if (!row) return errorResult(`No article found for slug "${slug}"`)
      return textResult(toNewsItem(row))
    },
  )

  server.registerTool(
    'list_ai_models',
    {
      title: 'List AI Models',
      description: 'List AI models with pricing, context window, and speed from the Specs benchmark database.',
      inputSchema: {
        limit: z.number().int().min(1).max(200).optional().describe('Max results (default 50)'),
        offset: z.number().int().min(0).optional().describe('Pagination offset (default 0)'),
      },
    },
    async ({ limit, offset }) => {
      const rows = await fetchModelsList({ limit: limit ?? 50, offset: offset ?? 0 })
      return textResult(rows.map(toModelItem))
    },
  )

  server.registerTool(
    'get_model',
    {
      title: 'Get AI Model',
      description: 'Get a single AI model by slug: pricing, context window, speed.',
      inputSchema: { slug: z.string().min(1).describe('Model slug') },
    },
    async ({ slug }) => {
      const row = await fetchModelBySlug(slug)
      if (!row) return errorResult(`No model found for slug "${slug}"`)
      return textResult(toModelItem(row))
    },
  )

  server.registerTool(
    'get_intelligence_ranking',
    {
      title: 'Get AI Intelligence Ranking',
      description:
        'Artificial Analysis Intelligence Index in this reference implementation, deduplicated by model family. The published ranking is at https://specs.ia.br/ranking.',
      inputSchema: { limit: z.number().int().min(1).max(100).optional().describe('Max results (default 30)') },
    },
    async ({ limit }) => {
      const rows = await fetchIntelligenceRanking(limit ?? 30)
      return textResult({
        source: 'Artificial Analysis Intelligence Index',
        ranking: rows.map((r, i) => toRankingItem(r, i + 1)),
      })
    },
  )

  server.registerTool(
    'search_tools',
    {
      title: 'Search AI Tools',
      description: 'AI tools directory from Specs with pricing, ratings, and categories.',
      inputSchema: {
        limit: z.number().int().min(1).max(200).optional().describe('Max results (default 50)'),
        offset: z.number().int().min(0).optional().describe('Pagination offset (default 0)'),
      },
    },
    async ({ limit, offset }) => {
      const rows = await fetchToolsList({ limit: limit ?? 50, offset: offset ?? 0 })
      return textResult(rows.map(toToolItem))
    },
  )

  server.registerTool(
    'list_tutorials',
    {
      title: 'List AI Tutorials',
      description: 'Tutorials and guides from Specs.',
      inputSchema: {
        limit: z.number().int().min(1).max(100).optional().describe('Max results (default 30)'),
        offset: z.number().int().min(0).optional().describe('Pagination offset (default 0)'),
      },
    },
    async ({ limit, offset }) => {
      const rows = await fetchTutorialsList({ limit: limit ?? 30, offset: offset ?? 0 })
      return textResult(rows.map(toTutorialItem))
    },
  )

  return server
}
