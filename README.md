# MCP Parts Catalogue — mcp-directory

Industrial parts-catalogue style directory of MCP servers, ranked on **Purpose**, **Maintenance** and **Security**.
Preview: https://mcp-directory.sinxu-xsy.workers.dev (target domain mcp.incidental.site, not bound yet).

## How it runs unattended (no LLM / AI credits anywhere)
Live: https://mcp.incidental.site (Workers Custom Domain) · preview https://mcp-directory.sinxu-xsy.workers.dev

**The only data pipeline is the Worker cron** (`*/10 * * * *` → `Catalog.tick()` in the Durable Object, code in `src/pipeline.js`).
Each tick is capped at 800 outbound subrequests (Workers Paid; verified 1,010 in one invocation) and resumes from cursors kept in DO SQLite:

| step | cadence | subrequests |
|---|---|---|
| Registry incremental (`updated_since`) | every tick | 1–30 |
| Registry full crawl (deletions/status), cursor `reg_cursor` | daily, ≤250 pages/tick (~4 ticks) | ≤250 |
| Reference servers README (raw.githubusercontent) | every 6 h | 1 |
| GitHub topic discovery (`topic:mcp-server` search) | every tick, **only with `GH_TOKEN`** | 2–20 |
| Repo enrichment: stars, topics, licence, archived, security policy, lockfiles, Dependabot/Renovate, CI security-scan workflows, latest commit, commits in 90 d, latest release | every tick, priority queue | rest of budget (public pages: ~4.2/repo → ~180 repos/tick; GraphQL with token: 20 repos/request) |
| OSV.dev querybatch | every tick | ≤10 |
| Snapshot build (scores + 10-locale one-liners, top 3,000 + 400 newest) | when anything changed, or ≥55 min | 0 |

Without a token the Worker reads GitHub's public repository pages and commit/release Atom feeds (the anonymous REST/GraphQL API is
exhausted on Cloudflare egress IPs and the topics page returns 429). Closed-issue counts and primary language need the API, so they
are carried over from the last authenticated read. **Recommended:** a fine-grained, read-only, public-repos-only token as a Worker secret
(`npx wrangler secret put GH_TOKEN`) switches enrichment to GraphQL and re-enables topic discovery.

Health: `GET /status.json` (last 12 ticks, subrequests used, counts incl. `listed_with_v2_signals`). Manual: `/__tick`, `/__seed`, `/__import` with `x-cron-key`.

GitHub Actions no longer touch data: `monitor.yml` (every 6 h, fails if the snapshot is >3 h old; logs status to the `monitor` branch),
`keepalive.yml` (1st/16th), and `sync.yml` = manual-only Python fallback (`scripts/pipeline.py`, same method) whose `data` branch can be loaded with `/__import`.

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
