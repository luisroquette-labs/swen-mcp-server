# Specs MCP Server (reference source)

[![Product site](https://img.shields.io/badge/product%20site-live-EC008C?style=flat-square)](https://luisroquette-labs.github.io/swen-mcp-server/)

This repository contains the **reference implementation** of the source code
behind the public [Model Context Protocol](https://modelcontextprotocol.io)
(MCP) server hosted at:

```
https://specs.ia.br/api/mcp
```

[Specs](https://specs.ia.br), formerly SWEN.AI, is a Brazilian portal covering AI news, model
benchmarks, tools and tutorials. This MCP server exposes that data to AI
agents and MCP-compatible clients (Claude, Claude Code, etc.) with **no API
key required** (IP-based rate limiting only).

## Reference implementation

This repository shows the MCP tool registration, data reads, and response
mapping. The hosted endpoint provides the current production behavior. See
[Security](#security) for details.

### Connecting an MCP client

```json
{
  "mcpServers": {
    "specs": {
      "url": "https://specs.ia.br/api/mcp"
    }
  }
}
```

Existing client configurations can keep their `swen-ai` alias and use the Specs endpoint above.

## Tools on the hosted service

| Tool | Description |
|---|---|
| `search_news` | Search/list published AI news articles |
| `get_news_article` | Fetch a single news article by slug |
| `list_ai_models` | List tracked AI models |
| `get_model` | Fetch a single AI model by slug |
| `get_intelligence_ranking` | Get the published Artificial Analysis Intelligence Index ranking |
| `search_tools` | Search/list AI tools in the directory |
| `list_tutorials` | List tutorials |

Every tool is a thin wrapper: it validates input, calls a `fetchers.ts`
function to read from Postgres (via Supabase's REST API using the public
anon key), maps the row to a stable public contract (`mappers.ts` /
`types.ts`), and returns JSON.

## Files in this repo

```
src/lib/api-v1/
  mcp-server.ts     tool registration (the 7 tools above)
  fetchers.ts       data-fetching functions (reads only, public anon key)
  mappers.ts        DB row → public contract mapping
  types.ts          public contract types (NewsItem, ModelItem, ...)
src/lib/ranking/
  fetch-aa.ts       reference ranking logic (dedup + sort)
src/lib/benchmark/
  freshness.ts      filters out stale benchmark scores
src/lib/i18n/
  config.ts         locale constants used by the mappers
```

This source snapshot is maintained manually and can lag the hosted service.
The [historical architecture decisions](docs/adr/) describe earlier versions
under the SWEN brand.

## Also see

- REST API docs (API key required, higher rate limits): https://specs.ia.br/developers
- Full portal: https://specs.ia.br

## Security

This repo deliberately **excludes**:
- `auth.ts` — API key validation and rate-limiting logic
- `key-crypto.ts` — API key hashing
- Any environment variable, credential, or internal Supabase project
  reference beyond the two values that are public by design:
  `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (already
  shipped in every page's browser bundle on specs.ia.br; access is governed
  by Postgres Row Level Security, not by keeping this value secret).

If you believe you've found a security issue with the hosted endpoint,
please report it privately rather than opening a public issue.

## License

MIT — see [LICENSE](LICENSE).
