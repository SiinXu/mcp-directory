// Unattended freshness pipeline that runs inside the Catalog Durable Object on the Worker cron.
// Ported from scripts/pipeline.py (method 2026-11-30.3). Deterministic: no LLM / AI credits.
// Steps per tick, all bounded by a subrequest budget and resumable via cursors stored in DO SQLite:
//   registry incremental (updated_since) -> registry full crawl slice (daily, cursor) -> reference README (6h)
//   -> GitHub topic discovery (token only) -> repo enrichment slice -> OSV slice -> snapshot build.
import VOCAB from "../shared/vocab.json";

export const METHOD = "2026-11-30.3";
const REG = "https://registry.modelcontextprotocol.io/v0/servers";
const UA = "Mozilla/5.0 (compatible; mcp-parts-catalogue/1.0; +https://mcp.incidental.site/en/about/)";
const BUDGET = 800;            // max outbound subrequests per tick (Workers Paid allows 1,000+; we stay under 1,000)
const LIST_N = 3000, NEW_N = 400;
export const PSCHEMA = `CREATE TABLE IF NOT EXISTS reg(n TEXT PRIMARY KEY, k TEXT, rp TEXT, up TEXT, st TEXT, h TEXT, seen TEXT, j TEXT);
CREATE INDEX IF NOT EXISTS reg_k ON reg(k);CREATE INDEX IF NOT EXISTS reg_rp ON reg(rp);CREATE INDEX IF NOT EXISTS reg_up ON reg(up);
CREATE TABLE IF NOT EXISTS gh(r TEXT PRIMARY KEY, at TEXT, v INTEGER, miss INTEGER, j TEXT);CREATE INDEX IF NOT EXISTS gh_at ON gh(at);
CREATE TABLE IF NOT EXISTS srch(r TEXT PRIMARY KEY, isnew INTEGER, at TEXT);
CREATE TABLE IF NOT EXISTS osv(k TEXT PRIMARY KEY, at TEXT, n INTEGER, ids TEXT);
CREATE TABLE IF NOT EXISTS hist(r TEXT PRIMARY KEY, j TEXT);
CREATE TABLE IF NOT EXISTS pruns(at TEXT, ok INTEGER, j TEXT);
CREATE TABLE IF NOT EXISTS srvh(id TEXT PRIMARY KEY, h TEXT)`;

const CAPS = VOCAB.caps.map(c => ({ id: c.id, cat: c.cat, re: new RegExp(c.re, "g"), re1: new RegExp(c.re), p: c.p }));
const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;
const OSI = new Set(["MIT", "Apache-2.0", "BSD-3-Clause", "BSD-2-Clause", "ISC", "MPL-2.0", "GPL-3.0", "GPL-2.0", "AGPL-3.0", "LGPL-3.0", "LGPL-2.1", "Unlicense", "0BSD", "EPL-2.0", "CC0-1.0", "BSL-1.0", "Zlib", "Artistic-2.0", "EUPL-1.2", "MIT-0", "BlueOak-1.0.0", "GPL-3.0-only", "GPL-3.0-or-later", "AGPL-3.0-only", "AGPL-3.0-or-later"]);
const LOCKS = ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "uv.lock", "poetry.lock", "Cargo.lock", "go.sum", "bun.lockb"];
const SCAN = /codeql|scorecard|semgrep|trivy|snyk|gitleaks|trufflehog|osv|security|audit|dependency-review|zizmor|bandit|gosec/;
const ECO = { npm: "npm", pypi: "PyPI", cargo: "crates.io", nuget: "NuGet" };

export function repoOf(u) {
  const m = (u || "").match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/);
  if (!m) return null;
  const r = m[2].replace(/\.git$/, "");
  return r && r !== "." && r !== ".." ? (m[1] + "/" + r).toLowerCase() : null;
}
function compact(s) {
  const v = s.server, m = (s._meta || {})["io.modelcontextprotocol.registry/official"] || {};
  const pk = (v.packages || []).map(p => ({ t: p.registryType, id: p.identifier, v: p.version, tr: (p.transport || {}).type, sec: (p.environmentVariables || []).some(e => e.isSecret), env: (p.environmentVariables || []).map(e => e.name).slice(0, 8) }));
  const rm = (v.remotes || []).map(r => ({ t: r.type, u: r.url, sec: (r.headers || []).some(h => h.isSecret) }));
  return { n: v.name, ti: v.title, d: v.description, v: v.version, w: v.websiteUrl, r: (v.repository || {}).url, sf: (v.repository || {}).subfolder, pk, rm, st: m.status, pub: m.publishedAt, up: m.updatedAt };
}
function regKey(c) {
  const rp = repoOf(c.r);
  if (rp && c.sf) return rp + "/" + c.sf.replace(/^\/+|\/+$/g, "").toLowerCase();
  return rp || "reg:" + c.n;
}
async function sha(s) { const b = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s)); return [...new Uint8Array(b)].slice(0, 8).map(x => x.toString(16).padStart(2, "0")).join(""); }
const days = (s, now) => { if (!s) return null; const t = Date.parse(s); return isNaN(t) ? null : (now - t) / 864e5; };
const rec = (d, steps) => { if (d == null) return 0; for (const [lim, p] of steps) if (d <= lim) return p; return 0; };
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
const pyRound = x => { const f = Math.floor(x), d = x - f; if (Math.abs(d - 0.5) < 1e-9) return f % 2 === 0 ? f : f + 1; return Math.round(x); }; // Python banker's rounding

export class Pipe {
  constructor(sql, env) { this.sql = sql; this.env = env; this.sub = 0; this.now = Date.now(); this.nowS = new Date(this.now).toISOString().replace(/\.\d+Z$/, "Z"); this.log = {}; }
  all(q, ...b) { return this.sql.exec(q, ...b).toArray(); }
  one(q, ...b) { return this.all(q, ...b)[0] || null; }
  kv(k) { const r = this.one("SELECT v FROM kv WHERE k=?", k); return r ? r.v : null; }
  setkv(k, v) { this.sql.exec("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, String(v)); }
  left() { return BUDGET - this.sub; }
  async get(u, opt = {}, tries = 2) {
    for (let i = 0; i < tries; i++) {
      if (this.sub >= BUDGET) throw new Error("budget");
      this.sub++;
      try { const r = await fetch(u, { ...opt, headers: { "user-agent": UA, ...(opt.headers || {}) } }); if (r.status >= 500 && i < tries - 1) { await r.arrayBuffer(); continue; } return r; }
      catch (e) { if (i === tries - 1) throw e; }
    }
  }

  // ---------- registry ----------
  async regPage(q, gen) {
    const r = await this.get(REG + "?" + new URLSearchParams(q), {}, 3);
    if (!r.ok) throw new Error("registry HTTP " + r.status);
    const d = await r.json();
    const rows = (d.servers || []).map(compact);
    let changed = 0;
    if (rows.length) {
      const names = rows.map(c => c.n);
      const old = new Map(this.all("SELECT n,h FROM reg WHERE n IN (SELECT value FROM json_each(?))", JSON.stringify(names)).map(x => [x.n, x.h]));
      for (const c of rows) {
        const j = JSON.stringify(c), h = await sha(j);
        if (old.get(c.n) === h) continue;
        changed++;
        this.sql.exec("INSERT INTO reg(n,k,rp,up,st,h,seen,j) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(n) DO UPDATE SET k=excluded.k,rp=excluded.rp,up=excluded.up,st=excluded.st,h=excluded.h,seen=excluded.seen,j=excluded.j",
          c.n, regKey(c), repoOf(c.r), c.up || "", c.st || "", h, gen || "", j);
      }
      if (gen) this.sql.exec("UPDATE reg SET seen=? WHERE n IN (SELECT value FROM json_each(?)) AND seen<>?", gen, JSON.stringify(names), gen);
    }
    return { n: rows.length, changed, next: (d.metadata || {}).nextCursor || null };
  }
  async registryIncremental() {
    const since = this.kv("reg_since");
    if (!since) return this.log.registry_inc = { skipped: "no full crawl yet" };
    const gen = this.kv("reg_cursor") ? this.kv("reg_gen") : null;
    let cur = null, n = 0, changed = 0, pages = 0;
    const start = new Date(this.now - 10 * 60e3).toISOString();
    do { const p = await this.regPage({ limit: "100", version: "latest", updated_since: since, ...(cur ? { cursor: cur } : {}) }, gen); n += p.n; changed += p.changed; cur = p.n ? p.next : null; pages++; } while (cur && pages < 30);
    if (!cur) this.setkv("reg_since", start);
    this.setkv("reg_ok", this.nowS);
    this.log.registry_inc = { since, pages, seen: n, changed };
    return changed;
  }
  async registryFull(maxPages) {
    const fullAt = this.kv("reg_full_at"); let cur = this.kv("reg_cursor");
    if (!cur && fullAt && this.now - Date.parse(fullAt) < 864e5) return this.log.registry_full = { skipped: "done " + fullAt };
    let gen = this.kv("reg_gen");
    if (!cur) { gen = this.nowS; this.setkv("reg_gen", gen); this.setkv("reg_started", this.nowS); cur = "START"; }
    let pages = 0, n = 0, changed = 0, done = false;
    while (pages < maxPages && this.left() > 120) {
      const p = await this.regPage({ limit: "100", version: "latest", ...(cur !== "START" ? { cursor: cur } : {}) }, gen);
      pages++; n += p.n; changed += p.changed;
      if (!p.next || !p.n) { done = true; break; }
      cur = p.next; this.setkv("reg_cursor", cur);
    }
    let removed = 0;
    if (done) {
      removed = this.one("SELECT COUNT(*) c FROM reg WHERE seen<>?", gen).c;
      this.sql.exec("DELETE FROM reg WHERE seen<>?", gen);
      this.sql.exec("DELETE FROM kv WHERE k='reg_cursor'");
      this.setkv("reg_full_at", this.nowS); this.setkv("reg_ok", this.nowS);
      if (!this.kv("reg_since")) this.setkv("reg_since", this.kv("reg_started"));
    }
    this.log.registry_full = { gen, pages, seen: n, changed, done, removed, total: this.one("SELECT COUNT(*) c FROM reg").c };
    return changed + removed;
  }

  // ---------- reference servers (README) ----------
  async reference() {
    const at = this.kv("ref_at");
    if (at && this.now - Date.parse(at) < 6 * 3.6e6) return 0;
    const r = await this.get("https://raw.githubusercontent.com/modelcontextprotocol/servers/main/README.md");
    if (!r.ok) { this.log.reference = { err: r.status }; return 0; }
    const md = await r.text(); const ref = []; let sec = null;
    for (const line of md.split("\n")) {
      const h = line.match(/^#{2,4}\s+(.*)/); if (h) sec = h[1].replace(/[^\w\s&-]/g, "").trim();
      const m = line.match(/^\s*[-*]\s+(?:<img[^>]*>\s*)?\*\*\[([^\]]+)\]\((https?:\/\/github\.com\/[^)\s#]+|src\/[^)\s]+)\)\*\*\s*[-–:]?\s*(.*)/);
      if (m) { let url = m[2]; if (url.startsWith("src/")) url = "https://github.com/modelcontextprotocol/servers/tree/main/" + url; ref.push({ name: m[1], url, desc: m[3].replace(/<[^>]+>/g, "").trim(), section: sec }); }
    }
    if (ref.length) { this.setkv("reference", JSON.stringify(ref)); this.setkv("ref_at", this.nowS); }
    this.log.reference = { n: ref.length };
    return ref.length ? 1 : 0;
  }

  // ---------- GitHub topic discovery (needs a token: anonymous topic pages and search API return 429 from Workers) ----------
  async discovery() {
    const tok = this.env.GH_TOKEN;
    if (!tok) return this.log.discovery = { skipped: "no GH_TOKEN secret: topic:mcp-server discovery paused, seeded list kept" };
    const H = { authorization: "Bearer " + tok, accept: "application/vnd.github+json" };
    const full = !this.kv("search_at") || this.now - Date.parse(this.kv("search_at")) > 5.5 * 3.6e6;
    const d3 = new Date(this.now - 3 * 864e5).toISOString().slice(0, 10), d14 = new Date(this.now - 14 * 864e5).toISOString().slice(0, 10);
    const qs = full ? [["topic:mcp-server", "stars", 10], ["topic:mcp-server pushed:>=" + d14, "stars", 5], ["topic:mcp-server created:>=" + d3, "updated", 5]] : [["topic:mcp-server created:>=" + d3, "updated", 2]];
    let n = 0, nw = 0;
    for (const [q, sort, pages] of qs) for (let p = 1; p <= pages; p++) {
      const r = await this.get(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=${sort}&order=desc&per_page=100&page=${p}`, { headers: H });
      if (!r.ok) { await r.arrayBuffer(); break; }
      const d = await r.json(); const isnew = q.includes("created:") ? 1 : 0;
      for (const it of d.items || []) { this.sql.exec("INSERT INTO srch(r,isnew,at) VALUES(?,?,?) ON CONFLICT(r) DO UPDATE SET isnew=MAX(isnew,excluded.isnew),at=excluded.at", it.full_name.toLowerCase(), isnew, this.nowS); n++; nw += isnew; }
      if ((d.items || []).length < 100) break;
    }
    if (full) this.setkv("search_at", this.nowS);
    this.sql.exec("UPDATE srch SET isnew=0 WHERE isnew=1 AND at<?", new Date(this.now - 3 * 864e5).toISOString());
    this.log.discovery = { full, seen: n, new: nw };
    return n;
  }

  // ---------- enrichment ----------
  enrichQueue(maxN) {
    const listed = JSON.parse(this.kv("listed_repos") || "[]");
    const out = new Set();
    const ghRows = new Map(this.all("SELECT r,at,v,miss FROM gh WHERE r IN (SELECT value FROM json_each(?))", JSON.stringify(listed)).map(x => [x.r, x]));
    // 1) listed repos that lack the v2 signals (dependency bots, workflows) or were never fetched
    for (const r of listed) { const g = ghRows.get(r); if (!g || (!g.miss && (g.v || 0) < 2)) out.add(r); if (out.size >= maxN) return [...out]; }
    // 2) newly seen repos (registry, reference, topic search) never fetched, newest registry updates first
    for (const x of this.all("SELECT r FROM (SELECT rp r, MAX(up) u FROM reg WHERE rp IS NOT NULL GROUP BY rp UNION ALL SELECT r, at u FROM srch) WHERE r NOT IN (SELECT r FROM gh) GROUP BY r ORDER BY MAX(u) DESC LIMIT ?", maxN)) { out.add(x.r); if (out.size >= maxN) return [...out]; }
    // 3) listed repos older than 24 h, stalest first
    const day = new Date(this.now - 864e5).toISOString();
    for (const r of listed.map(r => [r, (ghRows.get(r) || {}).at || ""]).filter(x => x[1] < day).sort((a, b) => a[1] < b[1] ? -1 : 1).map(x => x[0])) { out.add(r); if (out.size >= maxN) return [...out]; }
    // 4) everything else older than 7 days
    for (const x of this.all("SELECT r FROM gh WHERE at<? ORDER BY at LIMIT ?", new Date(this.now - 7 * 864e5).toISOString(), maxN)) { out.add(x.r); if (out.size >= maxN) break; }
    return [...out];
  }
  saveGh(r, g, prev) {
    if (!g) { this.sql.exec("INSERT INTO gh(r,at,v,miss,j) VALUES(?,?,0,1,'{}') ON CONFLICT(r) DO UPDATE SET at=excluded.at,miss=1", r, this.nowS); return; }
    if (prev && !prev._missing) { // fields the anonymous path cannot see are carried over from the last authenticated read, with their own timestamp
      if (g.closedIssues == null && prev.closedIssues) { g.closedIssues = prev.closedIssues; g._closed_at = prev._closed_at || prev._at; }
      if (!g.primaryLanguage && prev.primaryLanguage) g.primaryLanguage = prev.primaryLanguage;
    }
    g._at = this.nowS; g._v = 2;
    this.sql.exec("INSERT INTO gh(r,at,v,miss,j) VALUES(?,?,2,0,?) ON CONFLICT(r) DO UPDATE SET at=excluded.at,v=2,miss=0,j=excluded.j", r, this.nowS, JSON.stringify(g));
    if (g.stargazerCount != null) {
      const h = JSON.parse((this.one("SELECT j FROM hist WHERE r=?", r) || { j: "{}" }).j); h[this.nowS.slice(0, 10)] = g.stargazerCount;
      const cut = new Date(this.now - 35 * 864e5).toISOString().slice(0, 10); for (const d of Object.keys(h)) if (d < cut) delete h[d];
      this.sql.exec("INSERT INTO hist(r,j) VALUES(?,?) ON CONFLICT(r) DO UPDATE SET j=excluded.j", r, JSON.stringify(h));
    }
  }
  async enrich() {
    const tok = this.env.GH_TOKEN;
    const per = tok ? 1 / 20 : 4.2; // average subrequests per repo
    const reserve = 25;            // OSV + snapshot safety margin
    const maxN = Math.max(0, Math.floor((this.left() - reserve) / per));
    const todo = this.enrichQueue(Math.min(maxN, tok ? 2000 : 400));
    const prevMap = new Map(this.all("SELECT r,j,miss FROM gh WHERE r IN (SELECT value FROM json_each(?))", JSON.stringify(todo)).map(x => [x.r, x.miss ? { _missing: true } : JSON.parse(x.j)]));
    let ok = 0, miss = 0, limited = 0, err = 0;
    if (tok) {
      for (let i = 0; i < todo.length && this.left() > reserve; i += 20) {
        const part = todo.slice(i, i + 20); const got = await this.graphql(part, tok);
        if (got === null) { err++; continue; }
        for (const r of part) { this.saveGh(r, got[r] || null, prevMap.get(r)); got[r] ? ok++ : miss++; }
      }
    } else {
      let stop = false, idx = 0;
      const worker = async () => {
        while (!stop && idx < todo.length && this.left() > reserve + 5) {
          const r = todo[idx++];
          try { const g = await this.htmlRepo(r); this.saveGh(r, g, prevMap.get(r)); g ? ok++ : miss++; }
          catch (e) { if (String(e.message).startsWith("429")) { limited++; stop = true; } else if (e.message !== "budget") err++; }
        }
      };
      await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
    }
    this.setkv("gh_ok", this.nowS);
    this.log.enrich = { mode: tok ? "graphql" : "public-html", queued: todo.length, ok, missing: miss, rate_limited: limited, errors: err };
    return ok + miss;
  }
  async graphql(part, tok) {
    const since = new Date(this.now - 90 * 864e5).toISOString().slice(0, 10) + "T00:00:00Z";
    const F = `nameWithOwner url description homepageUrl stargazerCount forkCount pushedAt createdAt isArchived isFork isDisabled primaryLanguage{name} licenseInfo{spdxId name} owner{__typename login} latestRelease{publishedAt tagName} repositoryTopics(first:12){nodes{topic{name}}} openIssues:issues(states:OPEN){totalCount} closedIssues:issues(states:CLOSED){totalCount} isSecurityPolicyEnabled defaultBranchRef{target{... on Commit{committedDate history(since:"${since}"){totalCount}}}} ` +
      LOCKS.map((f, i) => `l${i + 1}:object(expression:"HEAD:${f}"){id}`).join(" ") + ` dp1:object(expression:"HEAD:.github/dependabot.yml"){id} dp2:object(expression:"HEAD:.github/dependabot.yaml"){id} rn1:object(expression:"HEAD:renovate.json"){id} rn2:object(expression:"HEAD:.github/renovate.json"){id} rn3:object(expression:"HEAD:renovate.json5"){id} wf:object(expression:"HEAD:.github/workflows"){... on Tree{entries{name}}}`;
    const q = "{" + part.map((r, j) => { const [o, n] = r.split("/"); return `r${j}:repository(owner:${JSON.stringify(o)},name:${JSON.stringify(n)}){${F}}`; }).join(" ") + "}";
    const res = await this.get("https://api.github.com/graphql", { method: "POST", headers: { authorization: "Bearer " + tok, "content-type": "application/json" }, body: JSON.stringify({ query: q }) });
    if (!res.ok) { await res.arrayBuffer(); return null; }
    const d = await res.json(); const out = {};
    part.forEach((r, j) => { const v = (d.data || {})["r" + j]; if (v) out[r] = v; });
    return out;
  }
  async htmlRepo(r) {
    const H = { accept: "text/html" };
    const res = await this.get("https://github.com/" + r, { headers: H });
    if (res.status === 404 || res.status === 451) { await res.arrayBuffer(); return null; }
    if (res.status === 429) { await res.arrayBuffer(); throw new Error("429"); }
    if (!res.ok) { await res.arrayBuffer(); throw new Error("HTTP " + res.status); }
    const h = await res.text();
    const m1 = (re, i = 1) => { const m = h.match(re); return m ? m[i] : null; };
    const js = s => { try { return JSON.parse('"' + s + '"'); } catch { return s; } };
    const owner = m1(/"ownerLogin":"([^"]+)"/), name = m1(/"repoName":"([^"]+)"/) || m1(/"name":"([^"]+)","ownerLogin"/);
    const stars = m1(/"stargazerCount":(\d+)/);
    if (!owner || stars == null) throw new Error("parse");
    const items = [...new Set([...h.matchAll(/"path":"([^"]+)","contentType":"(file|directory)"/g)].map(m => m[2][0] + ":" + m[1]))];
    const root = new Set(items.filter(x => !x.slice(2).includes("/")).map(x => x.slice(2)));
    const lic = h.match(/"license":\{"spdxId":(null|"[^"]*")/);
    const topics = (m1(/"topics":\[((?:\{"name":"[^"]+"\},?)*)\]/) || "").match(/"name":"([^"]+)"/g) || [];
    const rel = +(m1(/"releases":\{"releaseCount":(\d+)/) || 0);
    const g = {
      nameWithOwner: owner + "/" + (name || r.split("/")[1]), url: "https://github.com/" + owner + "/" + (name || r.split("/")[1]),
      description: js(m1(/"description":"((?:[^"\\]|\\.)*)","formattedDescription"/) || ""), homepageUrl: js(m1(/"website":"((?:[^"\\]|\\.)*)"/) || "") || null,
      stargazerCount: +stars, forkCount: +(m1(/"forksCount":(\d+)/) || 0), createdAt: m1(/"createdAt":"([^"]+)"/), isArchived: m1(/"isArchived":(true|false)/) === "true", isFork: m1(/"isFork":(true|false)/) === "true",
      licenseInfo: lic && lic[1] !== "null" ? { spdxId: JSON.parse(lic[1]) } : null, owner: { login: owner },
      repositoryTopics: { nodes: topics.map(t => ({ topic: { name: t.slice(8, -1) } })) },
      openIssues: { totalCount: +(m1(/"id":"issues"[^}]*?"count":(\d+)/) || 0) }, closedIssues: null,
      isSecurityPolicyEnabled: h.includes("security-ov-file") || />Security policy</.test(h), _src: "public-html",
    };
    LOCKS.forEach((f, i) => { if (root.has(f)) g["l" + (i + 1)] = { id: 1 }; });
    if (root.has("renovate.json")) g.rn1 = { id: 1 }; if (root.has("renovate.json5")) g.rn3 = { id: 1 };
    // commits feed: latest commit date + commits in the last 90 days (the feed holds the newest 20)
    const ca = await this.get(`https://github.com/${r}/commits.atom`);
    if (ca.status === 429) throw new Error("429");
    const at = ca.ok ? [...(await ca.text()).matchAll(/<entry>[\s\S]*?<updated>([^<]+)<\/updated>/g)].map(m => m[1]) : (await ca.arrayBuffer(), []);
    const c90 = at.filter(d => days(d, this.now) <= 90).length;
    g.pushedAt = at[0] || null;
    g.defaultBranchRef = { target: { committedDate: at[0] || null, history: { totalCount: c90 } } };
    if (rel > 0) {
      const ra = await this.get(`https://github.com/${r}/releases.atom`);
      if (ra.ok) { const t = await ra.text(); const m = t.match(/<entry>[\s\S]*?<updated>([^<]+)<\/updated>/); g.latestRelease = m ? { publishedAt: m[1] } : null; } else await ra.arrayBuffer();
    } else g.latestRelease = null;
    g.wf = null;
    if (root.has(".github")) {
      const t = await this.get(`https://github.com/${r}/tree/HEAD/.github`, { headers: H });
      const th = t.ok ? await t.text() : (await t.arrayBuffer(), "");
      const gi = new Set([...th.matchAll(/"path":"\.github\/([^"/]+)","contentType":"(file|directory)"/g)].map(m => m[1]));
      if (gi.has("dependabot.yml")) g.dp1 = { id: 1 }; if (gi.has("dependabot.yaml")) g.dp2 = { id: 1 }; if (gi.has("renovate.json")) g.rn2 = { id: 1 };
      if (gi.has("workflows")) {
        const w = await this.get(`https://github.com/${r}/tree/HEAD/.github/workflows`, { headers: H });
        const wh = w.ok ? await w.text() : (await w.arrayBuffer(), "");
        g.wf = { entries: [...new Set([...wh.matchAll(/"path":"\.github\/workflows\/([^"/]+)","contentType":"file"/g)].map(m => m[1]))].map(name => ({ name })) };
      }
    }
    return g;
  }

  // ---------- OSV ----------
  async osv() {
    const todo = JSON.parse(this.kv("osv_todo") || "[]"); let done = 0, batches = 0;
    while (todo.length && batches < 10 && this.left() > 3) {
      const part = todo.splice(0, 500); batches++;
      const q = part.map(k => { const [eco, rest] = [k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)]; const at = rest.lastIndexOf("@"); return { package: { name: rest.slice(0, at), ecosystem: eco }, version: rest.slice(at + 1) }; });
      const r = await this.get("https://api.osv.dev/v1/querybatch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ queries: q }) });
      if (!r.ok) { await r.arrayBuffer(); todo.unshift(...part); break; }
      const d = await r.json();
      part.forEach((k, i) => { const v = (d.results[i] || {}).vulns || []; this.sql.exec("INSERT INTO osv(k,at,n,ids) VALUES(?,?,?,?) ON CONFLICT(k) DO UPDATE SET at=excluded.at,n=excluded.n,ids=excluded.ids", k, this.nowS, v.length, JSON.stringify(v.map(x => x.id).slice(0, 5))); });
      done += part.length;
    }
    this.setkv("osv_todo", JSON.stringify(todo)); if (done) this.setkv("osv_ok", this.nowS);
    this.log.osv = { checked: done, waiting: todo.length };
    return done;
  }

  // ---------- snapshot build (two passes to stay inside Durable Object memory) ----------
  build(k, v, ctx, full) {
    const now = this.now, s = v.reg, rp = v.repo, x = v.ref; let g = rp ? ctx.gh.get(rp) : null;
    if (g && g._missing) g = null;
    const name = (s && (s.ti || s.n.split("/").pop())) || (x && x.name) || (rp ? rp.split("/")[1] : k);
    const desc = (s && s.d) || (x && x.desc) || (g && g.description) || "";
    const owner = (g && g.owner && g.owner.login) || (rp ? rp.split("/")[0] : null) || s.n.split("/")[0];
    const topics = (((g || {}).repositoryTopics || {}).nodes || []).map(n => n.topic.name);
    const text = [name, desc, topics.join(" ")].join(" ").toLowerCase(), lname = name.toLowerCase();
    const hits = [];
    for (const c of CAPS) { c.re.lastIndex = 0; const m = text.match(c.re); if (m) hits.push([m.length + (c.re1.test(lname) ? 3 : 0), c.id, c.cat]); }
    hits.sort((a, b) => b[0] - a[0]); const caps = hits.slice(0, 3).map(h => h[1]);
    const catw = {}; for (const [w, , cat] of hits) catw[cat] = (catw[cat] || 0) + w;
    let cat = "other", best = -1; for (const [c, w] of Object.entries(catw)) if (w > best) { best = w; cat = c; }
    const pk = (s || {}).pk || [], rm = (s || {}).rm || [];
    const transports = [...new Set([...pk.map(p => p.tr), ...rm.map(r => r.t)].filter(Boolean))].sort();
    let use = [0, 15, 25, 30][Math.min(caps.length, 3)];
    use += Math.min(20, pyRound(desc.length / 8)); use += (pk.length || rm.length) ? 15 : 0; use += s ? 10 : 0; use += Math.min(10, pyRound(2.5 * topics.length));
    const hp = (s || {}).w || (g || {}).homepageUrl; use += hp && !hp.includes("github.com") ? 5 : 0; use += ((s || {}).ti || x) ? 10 : 0; use = Math.min(100, use);
    const sig = {}; let act, actLim;
    if (g) {
      const pd = days(g.pushedAt, now), tgt = (g.defaultBranchRef || {}).target || {}, c90 = (tgt.history || {}).totalCount || 0;
      const rel = days((g.latestRelease || {}).publishedAt, now), oi = (g.openIssues || {}).totalCount || 0, ci = g.closedIssues ? g.closedIssues.totalCount : null, st = g.stargazerCount || 0;
      const a1 = rec(pd, [[3, 30], [14, 24], [30, 18], [90, 10], [180, 5]]);
      const a2 = pyRound(20 * Math.log10(Math.min(c90, 20) + 1) / Math.log10(21));        // 20+ commits in 90 days = 20
      const a3 = rec(rel, [[14, 15], [60, 10], [180, 5]]);
      const a4 = ci != null && oi + ci >= 20 ? pyRound(15 * ci / (oi + ci)) : 5;           // needs 20+ issues with known closed count
      const a5 = pyRound(Math.min(20, 20 * Math.log10(st + 1) / 5));
      act = a1 + a2 + a3 + a4 + a5; actLim = false;
      Object.assign(sig, { pushed: g.pushedAt, commits90: c90 >= 20 ? "20+" : c90, release: (g.latestRelease || {}).publishedAt || null, open_issues: oi, closed_issues: ci, stars: st, forks: g.forkCount, gh_at: g._at || null, gh_src: g._src || "graphql" });
      const hh = ctx.hist.get(rp) || {}; const wk = new Date(now - 7 * 864e5).toISOString().slice(0, 10); const old = Object.keys(hh).filter(d => d <= wk).sort();
      sig.stars_7d = old.length ? st - hh[old[old.length - 1]] : null; const ks = Object.keys(hh).sort(); sig.stars_first = ks.length ? ks[0] : null;
    } else { act = pyRound(rec(days((s || {}).up, now), [[3, 30], [14, 24], [30, 18], [90, 10], [180, 5]]) / 30 * 40); actLim = true; }
    let earned = 0, possible = 0; const ss = {};
    const add = (key, e, m, val) => { earned += e; possible += m; ss[key] = val; };
    if (g) {
      const lic = (g.licenseInfo || {}).spdxId; add("license", OSI.has(lic) ? 10 : lic ? 4 : 0, 10, lic || null);
      add("archived", g.isArchived ? 0 : 5, 5, !!g.isArchived);
      add("security_policy", g.isSecurityPolicyEnabled ? 15 : 0, 15, !!g.isSecurityPolicyEnabled);
      const lk = LOCKS.filter((f, i) => g["l" + (i + 1)]); add("lockfile", lk.length ? 10 : 0, 10, lk.slice(0, 2));
      if ((g._v || 0) >= 2) {
        const bot = (g.dp1 || g.dp2) ? "dependabot" : (g.rn1 || g.rn2 || g.rn3) ? "renovate" : null; add("dep_updates", bot ? 15 : 0, 15, bot);
        const scan = ((g.wf || {}).entries || []).map(e => e.name.toLowerCase()).filter(w => SCAN.test(w)); add("security_scan", scan.length ? 10 : 0, 10, scan.slice(0, 3));
      }
    }
    if (s) { const ver = s.n.split("/")[0].startsWith("io.github.") ? "github" : "domain"; add("publisher", ver === "domain" ? 10 : 6, 10, ver); add("registry_status", s.st === "active" ? 5 : 0, 5, s.st); }
    else add("publisher", 0, 10, "none");
    if (x && rp && rp.startsWith("modelcontextprotocol/")) ss.official_reference = true;
    let vul = null;
    for (const p of pk) { const eco = ECO[p.t]; const kk = `${eco}:${p.id}@${p.v}`; const o = ctx.osv.get(kk); if (o) { vul = (vul || 0) + o.n; (ss.osv_ids = ss.osv_ids || []).push(...o.ids); } else if (eco && p.id && p.v) ctx.osvTodo.add(kk); }
    for (const p of pk) { const eco = ECO[p.t]; const o = eco && ctx.osv.get(`${eco}:${p.id}@${p.v}`); if (o && o.stale) ctx.osvTodo.add(`${eco}:${p.id}@${p.v}`); }
    if (vul != null) add("known_vulns", vul ? 0 : 20, 20, vul);
    const sec = possible ? pyRound(100 * earned / possible * Math.min(1, possible / 90)) : 0;
    const total = pyRound(.3 * use + .35 * act + .35 * sec);
    const rid = slug(k.replace("reg:", "").replace(/\//g, "-"));
    const fs = [(s || {}).pub, (g || {}).createdAt].filter(Boolean).sort()[0] || this.nowS;
    const isNew = (days(fs, now) ?? 99) <= 3 || ctx.newset.has(rp);
    const lite = { id: rid, total, stars: (g || {}).stargazerCount ?? null, first_seen: fs, is_new: isNew, v2: !!(g && (g._v || 0) >= 2) };
    if (!full) return lite;
    const nmA = name && !HAN.test(name) ? name : (rp ? rp.split("/")[1] : s.n.split("/").pop());
    const ol = {}; const T = VOCAB.t;
    for (const lo of VOCAB.locales) {
      let first;
      if (caps.length) { const ph = caps.map(cid => VOCAB.caps.find(c => c.id === cid).p[lo]); const j = ph.length === 1 ? ph[0] : ph.slice(0, -1).join(T.sep[lo]) + T.and[lo] + ph[ph.length - 1]; first = T.lead[lo].replace("{caps}", j); }
      else first = T.fallback[lo].replace("{name}", lo === "zh-cn" || lo === "zh-tw" ? name : nmA);
      const kind = (rm.length ? "remote" : null) || (pk.find(p => ["npm", "pypi", "oci", "mcpb", "nuget", "cargo"].includes(p.t)) || {}).t || (rp ? "source" : null);
      ol[lo] = first + (kind && !["zh-cn", "zh-tw", "ja"].includes(lo) ? " " + T["run_" + kind][lo] : kind ? T["run_" + kind][lo] : "");
    }
    let inst = null;
    for (const p of pk) {
      if (p.t === "npm") { inst = { command: "npx", args: ["-y", p.v ? `${p.id}@${p.v}` : p.id] }; break; }
      if (p.t === "pypi") { inst = { command: "uvx", args: [p.v ? `${p.id}==${p.v}` : p.id] }; break; }
      if (p.t === "oci") { inst = { command: "docker", args: ["run", "-i", "--rm", p.id] }; break; }
    }
    if (!inst && rm.length) inst = { type: rm[0].t, url: rm[0].u };
    const srcs = [];
    if (s) srcs.push({ k: "registry", u: REG + "/" + encodeURIComponent(s.n) + "/versions/latest" });
    if (x) srcs.push({ k: "reference", u: "https://github.com/modelcontextprotocol/servers#reference-servers" });
    if (rp && ctx.srch.has(rp)) srcs.push({ k: "github_topic", u: "https://github.com/topics/mcp-server" });
    let repoUrl = (g && g.url) || (s && s.r) || (x && x.url) || (rp ? "https://github.com/" + rp : null);
    if (x) repoUrl = x.url; else if (s && s.sf && g) repoUrl = g.url + "/tree/HEAD/" + s.sf.replace(/^\/+|\/+$/g, "");
    const needs = pk.some(p => p.sec) || rm.some(r => r.sec);
    return { ...lite, name, name_ascii: nmA, reg: (s || {}).n || null, author: owner, author_url: g || rp ? "https://github.com/" + owner : null,
      repo: repoUrl, home: (s || {}).w || (g || {}).homepageUrl || null, desc: desc.slice(0, 600), desc_han: HAN.test(desc), name_han: HAN.test(name),
      cat, caps, lang: ((g || {}).primaryLanguage || {}).name || null, transport: transports,
      pkgs: pk.map(p => ({ t: p.t, id: p.id, v: p.v })).slice(0, 4), remote: rm.length ? rm[0].u : null, install: inst, needs_secret: needs,
      env: [...new Set(pk.flatMap(p => p.env || []))].sort().slice(0, 8), version: (s || {}).v || null, published: (s || {}).pub || null,
      updated: (g || {}).pushedAt || (s || {}).up || null,
      score: { use, act, sec, total, act_limited: actLim, sec_signals: Object.keys(ss).filter(k => k !== "osv_ids" && k !== "official_reference").length, sec_earned: earned, sec_possible: possible },
      signals: { ...sig, ...ss, topics: topics.slice(0, 8) }, ol, src: srcs, archived: !!(g || {}).isArchived, deprecated: (s || {}).st === "deprecated" };
  }
  loadCtx(keysRepos) {
    const gh = new Map(), hist = new Map(), osv = new Map();
    for (const x of this.all("SELECT r,j,miss FROM gh WHERE r IN (SELECT value FROM json_each(?))", JSON.stringify(keysRepos))) gh.set(x.r, x.miss ? { _missing: true } : JSON.parse(x.j));
    for (const x of this.all("SELECT r,j FROM hist WHERE r IN (SELECT value FROM json_each(?))", JSON.stringify(keysRepos))) hist.set(x.r, JSON.parse(x.j));
    return { gh, hist, osv };
  }
  async snapshot() {
    const t0 = Date.now();
    if (!this.kv("reg_full_at")) return this.log.snapshot = { skipped: "first full registry crawl still running" };
    const ref = JSON.parse(this.kv("reference") || "[]");
    const srch = new Set(this.all("SELECT r FROM srch").map(x => x.r)), newset = new Set(this.all("SELECT r FROM srch WHERE isnew=1").map(x => x.r));
    const osvAll = new Map(); const stale = new Date(this.now - 864e5).toISOString();
    for (const x of this.all("SELECT k,at,n,ids FROM osv")) osvAll.set(x.k, { n: x.n, ids: JSON.parse(x.ids), stale: x.at < stale });
    const osvTodo = new Set();
    // grouping (same rules as the Python pipeline): one entry per repo (+subfolder), registry-only entries by name
    const refMap = new Map();
    for (const x of ref) { const rp = repoOf(x.url); const sub = x.url.match(/\/tree\/main\/(src\/[^/]+)/); refMap.set(sub ? rp + "/" + sub[1].toLowerCase() : rp, x); }
    const regRepos = new Set(this.all("SELECT DISTINCT rp FROM reg WHERE rp IS NOT NULL AND st<>'deleted'").map(x => x.rp));
    const regKeys = new Set();
    const lite = []; const seen = new Set(); let off = 0; const CH = 3000;
    const handle = (k, v, ctx) => { const b = this.build(k, v, ctx, false); let id = b.id, n = 2; while (seen.has(b.id)) b.id = `${id}-${n++}`; seen.add(b.id); b.k = k; lite.push(b); };
    for (;;) {
      const rows = this.all("SELECT k, j, MAX(up) u FROM reg WHERE st<>'deleted' GROUP BY k ORDER BY k LIMIT ? OFFSET ?", CH, off);
      if (!rows.length) break; off += rows.length;
      const vs = rows.map(r => { const s = JSON.parse(r.j); regKeys.add(r.k); return [r.k, { repo: repoOf(s.r), reg: s, ref: refMap.get(r.k) }]; });
      const ctx = { ...this.loadCtx([...new Set(vs.map(v => v[1].repo).filter(Boolean))]), osv: osvAll, osvTodo, srch, newset };
      for (const [k, v] of vs) handle(k, v, ctx);
    }
    const extra = [];
    for (const [k, x] of refMap) if (!regKeys.has(k)) extra.push([k, { repo: repoOf(x.url), reg: null, ref: x }]);
    for (const r of srch) if (!regKeys.has(r) && !refMap.has(r) && !regRepos.has(r)) extra.push([r, { repo: r, reg: null }]);
    for (let i = 0; i < extra.length; i += CH) {
      const part = extra.slice(i, i + CH); const ctx = { ...this.loadCtx(part.map(v => v[1].repo).filter(Boolean)), osv: osvAll, osvTodo, srch, newset };
      for (const [k, v] of part) { if (!v.ref) { const g = ctx.gh.get(v.repo); if (!g || g._missing) continue; } handle(k, v, ctx); }
    }
    lite.sort((a, b) => b.total - a.total || (b.stars || 0) - (a.stars || 0));
    lite.forEach((b, i) => b.rank = i + 1);
    const top = lite.slice(0, LIST_N), ids = new Set(top.map(b => b.id));
    const newest = lite.filter(b => b.is_new && !ids.has(b.id)).sort((a, b) => a.first_seen < b.first_seen ? 1 : -1).slice(0, NEW_N);
    const listed = [...top, ...newest];
    // pass 2: full records for the listed set only
    const want = new Map(listed.map(b => [b.k, b]));
    const regSel = this.all("SELECT k, j, MAX(up) u FROM reg WHERE st<>'deleted' AND k IN (SELECT value FROM json_each(?)) GROUP BY k", JSON.stringify([...want.keys()]));
    const vmap = new Map(regSel.map(r => { const s = JSON.parse(r.j); return [r.k, { repo: repoOf(s.r), reg: s, ref: refMap.get(r.k) }]; }));
    for (const [k, x] of refMap) if (want.has(k) && !vmap.has(k)) vmap.set(k, { repo: repoOf(x.url), reg: null, ref: x });
    for (const k of want.keys()) if (!vmap.has(k)) vmap.set(k, { repo: k, reg: null });
    const ctx = { ...this.loadCtx([...new Set([...vmap.values()].map(v => v.repo).filter(Boolean))]), osv: osvAll, osvTodo: new Set(), srch, newset };
    const out = listed.map(b => { const f = this.build(b.k, vmap.get(b.k), ctx, true); f.id = b.id; f.rank = b.rank; return f; });
    // write servers table: only rows whose JSON changed
    const gen = this.nowS;
    const old = new Map(this.all("SELECT id, h FROM srvh").map(x => [x.id, x.h]));
    let written = 0; const langs = {}, trs = {}, cc = {};
    for (const s of out) {
      if (s.lang) langs[s.lang] = (langs[s.lang] || 0) + 1; for (const t of s.transport || []) trs[t] = (trs[t] || 0) + 1; cc[s.cat] = (cc[s.cat] || 0) + 1;
      const j = JSON.stringify(s), h = await sha(j);
      if (old.get(s.id) === h) { old.delete(s.id); continue; }
      old.delete(s.id); written++;
      this.sql.exec("INSERT INTO servers(id,rk,total,use_s,act_s,sec_s,stars,updated,first_seen,is_new,cat,lang,tr,q,gen,j) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET rk=excluded.rk,total=excluded.total,use_s=excluded.use_s,act_s=excluded.act_s,sec_s=excluded.sec_s,stars=excluded.stars,updated=excluded.updated,first_seen=excluded.first_seen,is_new=excluded.is_new,cat=excluded.cat,lang=excluded.lang,tr=excluded.tr,q=excluded.q,gen=excluded.gen,j=excluded.j",
        s.id, s.rank, s.score.total, s.score.use, s.score.act, s.score.sec, s.stars ?? null, s.updated || "", s.first_seen || "", s.is_new ? 1 : 0, s.cat, s.lang || "", (s.transport || []).join(","),
        [s.name, s.name_ascii, s.author, s.reg, s.desc, s.cat, (s.caps || []).join(" "), (s.signals.topics || []).join(" ")].join(" ").toLowerCase(), gen, j);
      this.sql.exec("INSERT INTO srvh(id,h) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET h=excluded.h", s.id, h);
    }
    const keep = new Set(out.map(s => s.id));
    this.sql.exec("DELETE FROM servers WHERE id NOT IN (SELECT value FROM json_each(?))", JSON.stringify([...keep]));
    this.sql.exec("DELETE FROM srvh WHERE id NOT IN (SELECT value FROM json_each(?))", JSON.stringify([...keep]));
    // OSV work list for the next ticks
    const prevTodo = JSON.parse(this.kv("osv_todo") || "[]");
    this.setkv("osv_todo", JSON.stringify([...new Set([...prevTodo, ...osvTodo])].slice(0, 30000)));
    const listedRepos = [...new Set(out.map(s => repoOf(s.repo)).filter(Boolean))];
    this.setkv("listed_repos", JSON.stringify(listedRepos));
    const v2 = out.filter(s => "dep_updates" in s.signals).length;
    const counts = { registry_entries: this.one("SELECT COUNT(*) c FROM reg").c, github_topic_repos: srch.size, reference: ref.length, enriched_repos: this.one("SELECT COUNT(*) c FROM gh WHERE miss=0").c,
      candidates: lite.length, listed: out.length, new: out.filter(s => s.is_new).length, listed_with_v2_signals: v2 };
    const runs = JSON.parse(this.kv("runs_log") || "[]");
    const man = { generated_at: gen, method_version: METHOD, pipeline: "worker-cron", counts, cats: cc,
      sources: { registry: { url: REG, ok_at: this.kv("reg_ok"), full_at: this.kv("reg_full_at") }, github: { url: "https://github.com/topics/mcp-server", ok_at: this.kv("gh_ok"), search_at: this.kv("search_at") },
        reference: { url: "https://github.com/modelcontextprotocol/servers", ok_at: this.kv("ref_at") }, osv: { url: "https://osv.dev", ok_at: this.kv("osv_ok") } },
      runs: [{ at: gen, steps: { registry: !this.log.registry_err, github_enrich: !!this.log.enrich, osv: true, snapshot: true }, counts }, ...runs].slice(0, 24) };
    this.setkv("runs_log", JSON.stringify(man.runs));
    this.setkv("manifest", JSON.stringify(man)); this.setkv("gen", gen); this.setkv("last_import", gen);
    const topF = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 14).map(e => e[0]);
    this.setkv("facets", JSON.stringify({ langs: topF(langs), trs: topF(trs) }));
    this.log.snapshot = { listed: out.length, candidates: lite.length, rows_written: written, v2_signals: v2, ms: Date.now() - t0 };
    return out.length;
  }

  async tick(opts = {}) {
    const t0 = Date.now(); let ok = true, changed = 0;
    const step = async (name, fn) => { try { changed += (await fn()) || 0; } catch (e) { ok = false; this.log[name + "_err"] = String(e.message || e).slice(0, 200); } };
    await step("registry", () => this.registryIncremental());
    await step("registry_full", () => this.registryFull(opts.regPages || 250));
    await step("reference", () => this.reference());
    await step("discovery", () => this.discovery());
    if (!opts.noEnrich) await step("enrich", () => this.enrich());
    await step("osv", () => this.osv());
    const last = this.kv("gen");
    if (changed || !last || this.now - Date.parse(last) > 55 * 60e3 || opts.forceBuild) await step("snapshot", () => this.snapshot());
    else this.log.snapshot = { skipped: "nothing changed" };
    const rec = { at: new Date(this.now).toISOString(), ok, ms: Date.now() - t0, subrequests: this.sub, budget: BUDGET, ...this.log };
    this.sql.exec("INSERT INTO pruns(at,ok,j) VALUES(?,?,?)", rec.at, ok ? 1 : 0, JSON.stringify(rec));
    this.sql.exec("DELETE FROM pruns WHERE rowid NOT IN (SELECT rowid FROM pruns ORDER BY at DESC LIMIT 300)");
    return rec;
  }
}
