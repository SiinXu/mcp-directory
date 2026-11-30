# MCP Parts Catalogue — mcp-directory

Industrial parts-catalogue style directory of MCP servers, ranked on **Purpose**, **Maintenance** and **Security**.
Preview: https://mcp-directory.sinxu-xsy.workers.dev (target domain mcp.incidental.site, not bound yet).

## How it runs unattended (no LLM / AI credits anywhere)
| Piece | Where | Schedule | What |
|---|---|---|---|
| `scripts/pipeline.py` | GitHub Actions `hourly-sync` | `17 * * * *` | MCP Registry delta (`updated_since`, full re-crawl every 24 h) → GitHub topic search (top + new) → GitHub GraphQL enrichment (new repos first, then oldest, 2,000/run) → OSV.dev vulns → deterministic scores + template one-liners in 10 locales → force-pushes `data` (output shards) and `state` (gzipped pipeline state) branches |
| `src/worker.js` | Cloudflare Worker `mcp-directory` | cron `41 * * * *` | Imports changed shards from the `data` branch into a SQLite Durable Object; serves SSR pages, `/api/*`, sitemap, robots |
| `keepalive.yml` | GitHub Actions | 1st + 16th of month | Commits to `main` if no activity for 25 days and re-enables `hourly-sync` (GitHub disables schedules after 60 idle days) |

Failure handling: the pipeline retries once; the Worker keeps the last good snapshot and shows a stale banner when the snapshot is older than 3 h; every import is logged (`/en/about/` → Sync log). Failed Actions runs email the repo owner.

## Data sources
- Official MCP Registry `https://registry.modelcontextprotocol.io/v0/servers?version=latest`
- GitHub topic `mcp-server` + `modelcontextprotocol/servers` reference servers (GraphQL signals)
- OSV.dev `querybatch` for published npm / PyPI / crates.io / NuGet versions

Every entry links to the original repository / homepage / registry record; descriptions are quoted verbatim with the author credited.

## Anti-scraping
robots.txt disallows AI crawlers (GPTBot, CCBot, ClaudeBot, Bytespider, …) and `/api/`; the Worker returns 403 to those user agents; `/api/*` is same-origin only and rate-limited to 60 req/min/IP; data is served paginated (24 per page), there is no single bulk file on the site.
Verify: `curl -A "GPTBot/1.2" -I https://…/en/` → 403; `curl https://…/api/list` → 403.

## Methodology
See `/en/about/` (translated into all 10 locales) and `scripts/pipeline.py`.

## Dev
`npm run deploy` (builds `public/assets`, deploys with wrangler). Locales: en, zh-cn, zh-tw, ja, ko, ms, vi, fr, es, de.
