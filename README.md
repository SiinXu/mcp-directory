<p align="center">
  <a href="https://mcp.incidental.site/"><img src="docs/assets/banner.jpg" alt="MCP Parts Catalogue: every MCP server, numbered and inspected" width="100%"></a>
</p>

<h1 align="center">MCP Parts Catalogue</h1>

<p align="center">
  <a href="https://mcp.incidental.site/"><img alt="Live site" src="https://img.shields.io/badge/live-mcp.incidental.site-F2B705?style=for-the-badge&labelColor=1A1C1B"></a>
  <a href="https://mcp.incidental.site/status.json"><img alt="Updates every 10 minutes" src="https://img.shields.io/badge/updates-every%2010%20min%20(Worker%20cron)-4F5A2E?style=for-the-badge&labelColor=1A1C1B"></a>
  <a href="https://mcp.incidental.site/en/about/"><img alt="Scoring method" src="https://img.shields.io/badge/method-2026--11--30.3-F2B705?style=for-the-badge&labelColor=1A1C1B"></a>
  <img alt="Licence" src="https://img.shields.io/badge/code%20licence-not%20yet%20chosen-5D615E?style=for-the-badge&labelColor=1A1C1B">
  <img alt="No AI credits" src="https://img.shields.io/badge/LLM%20calls-none-4F5A2E?style=for-the-badge&labelColor=1A1C1B">
</p>

<p align="center"><b>A live directory of Model Context Protocol (MCP) servers, presented as an industrial parts catalogue: every server is a numbered part, drawn as an isometric component and inspected on purpose, maintenance and security.</b></p>

<p align="center">
  <a href="https://mcp.incidental.site/en/">Catalogue</a> ·
  <a href="https://mcp.incidental.site/en/ranking/">Ranking</a> ·
  <a href="https://mcp.incidental.site/en/about/">Method</a> ·
  <a href="https://mcp.incidental.site/status.json">Pipeline status</a>
</p>

---

## At a glance

| | |
|---|---|
| **Live site** | https://mcp.incidental.site (Cloudflare Workers custom domain, bound 2026-11-30) |
| **Indexed** | about 78,000 servers from the official MCP Registry, plus 1,513 GitHub `mcp-server` topic repos and the 20 reference servers |
| **Ranked** | 3,400 shown: the top 3,000 by score plus up to 400 of the newest |
| **Refresh** | Cloudflare Worker cron every 10 minutes; the "Synced" time on every page is the real snapshot build time |
| **Languages** | English, Simplified Chinese, Traditional Chinese, Japanese, Korean, Malay, Vietnamese, French, Spanish, German |

Live counts and the last 12 pipeline runs are always at [`/status.json`](https://mcp.incidental.site/status.json).

## Screenshots

<p align="center">
  <img src="docs/assets/desktop-light.jpg" alt="Desktop, light theme: drawing-sheet hero with the exploded isometric illustration" width="49%">
  <img src="docs/assets/desktop-dark.jpg" alt="Desktop, dark theme" width="49%">
</p>
<p align="center">
  <img src="docs/assets/desktop-featured.jpg" alt="Featured bento: the five highest scores, with the top part on a yellow tile" width="49%">
  <img src="docs/assets/desktop-modal.jpg" alt="Server detail in a centred modal with one-line usage, source quote and install snippet" width="49%">
</p>
<p align="center">
  <img src="docs/assets/mobile-pair.jpg" alt="Mobile at 390 px, light and dark" width="60%">
</p>

## Highlights

- **One line per server:** a plain sentence saying what it lets your agent do and how it runs (npm, PyPI, Docker, hosted endpoint or from source). It is built from fixed keyword groups and hand-translated templates, so the wording is deterministic and the same in all 10 languages.
- **Three honest scores:**
  - **Purpose:** how clearly the server states what it is for.
  - **Maintenance:** last commit, commits in the last 90 days, latest release, issue handling and stars.
  - **Security:** licence, security policy, lockfile, Dependabot or Renovate, security scanning in CI, publisher namespace, registry status and known vulnerabilities from OSV.dev.

  Only observable signals count, and the method page shows every weight.
- **Spread, not a cluster:** live overall scores range from about 29 to 92 (median about 61, P90 about 76), with nothing at 98 or above.
- **Credit first:** every card links to the original repository, homepage and registry record. Descriptions are quoted verbatim and the author is named.
- **Catalogue UX:** the whole card is clickable and opens a centred modal (at most 760 px wide and 85% of the viewport tall). The modal state lives in the URL, and Esc, Back or a click on the backdrop closes it. It also has filters for category, language and transport, sorting, pagination, and light and dark themes.
- **Built to look like a product, not a template:** a drawing-sheet hero with a hazard stripe and title block, isometric part illustrations generated per server, Unbounded and IBM Plex fonts (self-hosted), and an industrial-yellow and olive palette.

## How auto-updating works

The Worker cron is the only data pipeline. GitHub Actions no longer produce or publish data.

```text
Cloudflare cron  */10 * * * *
   └─ Worker.scheduled() ──RPC──▶ Durable Object "Catalog" (SQLite)  ── tick(), max 800 subrequests
        1. MCP Registry, incremental (updated_since)              every tick
        2. MCP Registry, full crawl for deletions / status          daily, 250 pages per tick, cursor in SQLite
        3. Reference servers README (raw.githubusercontent.com)     every 6 h
        4. GitHub topic discovery (search API)                      only when a GH_TOKEN secret exists
        5. Repository enrichment, priority queue                    rest of the budget (~180 repos per tick)
        6. OSV.dev vulnerability batch                              every tick
        7. Snapshot build: scores, ranks, one-liners in 10 locales  when anything changed
```

- **Resumable:** cursors, queues and the last good snapshot live in Durable Object SQLite. A failed step is logged and retried on the next tick, and the site keeps serving the previous snapshot.
- **Within limits:** each tick stays under 800 outbound subrequests (Workers Paid allows more than 1,000) and stops enriching early when GitHub answers 429.
- **Repository signals without a token:** they come from public repository pages and commit and release Atom feeds. A fine-grained, read-only token stored as the Worker secret `GH_TOKEN` switches this to the GraphQL API (20 repos per request) and turns topic discovery back on.
- **GitHub Actions only watch and keep things alive:**
  - `monitor.yml` runs every 6 h, fails when the snapshot is more than 3 hours old, and logs `/status.json` to the `monitor` branch.
  - `keepalive.yml` makes sure the monitor workflow is not disabled after 60 days of inactivity.
  - `sync.yml` is a manual-only Python fallback (`scripts/pipeline.py`, same method) whose snapshot can be loaded with `/__import`.
- **No LLM or AI credits anywhere:** all text comes from templates and source data.

## Data sources and attribution

| Source | Used for | Terms |
|---|---|---|
| [Official MCP Registry](https://registry.modelcontextprotocol.io/) | server names, descriptions, packages, remotes, status | public API |
| [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | reference servers list | MIT-licensed README, linked back |
| GitHub repository pages and feeds, [`mcp-server` topic](https://github.com/topics/mcp-server) | maintenance and security signals | public data, each repo linked and credited |
| [OSV.dev](https://osv.dev/) | known vulnerabilities for exact npm / PyPI / crates.io / NuGet versions | CC-BY 4.0 data |

Listed projects keep their own licences. This catalogue only links to them, quotes their own descriptions, and is not affiliated with any of them.

## Anti-scraping

- `robots.txt` blocks AI crawlers (GPTBot, CCBot, ClaudeBot, Bytespider and others) and `/api/`.
- The zone's Cloudflare AI-crawler blocking and the Worker both return 403 to those user agents.
- `/api/*` is same-origin only and limited to 60 requests per minute per IP.
- Results are paginated at 24 per page, and there is no bulk download.

## Tech stack

- **Runtime:** Cloudflare Workers with static assets, Durable Objects (SQLite storage), the Workers rate-limiting binding and Cron Triggers
- **Rendering:** server-rendered HTML in plain JavaScript (`src/render.js`) and procedural SVG isometric art (`src/art.js`); no framework
- **Pipeline:** `src/pipeline.js` in the Durable Object, with `scripts/pipeline.py` kept as an equivalent manual fallback
- **Fonts:** Unbounded, IBM Plex Sans and IBM Plex Mono, self-hosted; pages in languages without CJK text load no CJK font
- **Tests:** Playwright acceptance checks in `tests/accept.py`. They cover overflow at 390 px, console errors, tap targets, modal behaviour, the Han-character check per locale and the bot blocking.

## Development

```bash
npm install
node scripts/build-assets.mjs     # copy web/ to public/assets and fingerprint
npx wrangler deploy               # deploy the Worker, cron and custom domain
python3 tests/accept.py https://mcp.incidental.site
```

- **Admin endpoints:** `/__tick`, `/__seed` and `/__import` need the `x-cron-key` header.
- **Translations:** UI strings and method texts are generated by `scripts/mki18n.py`, `scripts/mkabout.py` and `scripts/mkabout2.py`.
- **Design notes:** see [`DESIGN_NOTES.md`](DESIGN_NOTES.md).
