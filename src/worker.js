// MCP Parts Catalogue — Cloudflare Worker (SSR + API + 10-minute cron pipeline). No LLM calls anywhere.
import { DurableObject } from "cloudflare:workers";
import I18N from "./i18n.json";
import VOCAB from "../shared/vocab.json";
import { Pipe, PSCHEMA } from "./pipeline.js";
import { renderPage, renderCard, renderDetail, renderRanking, renderAbout, esc } from "./render.js";

const LOCS = VOCAB.locales;
const DEF = "en";
const PAGE = 24;
const AI_BOTS = /(GPTBot|ChatGPT-User|OAI-SearchBot|CCBot|ClaudeBot|Claude-Web|Claude-User|anthropic-ai|Bytespider|PerplexityBot|Perplexity-User|Amazonbot|Google-Extended|Applebot-Extended|meta-externalagent|meta-externalfetcher|FacebookBot|cohere-ai|cohere-training-data-crawler|Diffbot|ImagesiftBot|Omgilibot|omgili|YouBot|Timpibot|PetalBot|DataForSeoBot|AI2Bot|Ai2Bot-Dolma|Scrapy|img2dataset|webzio|SemrushBot-OCOB|Kangaroo Bot|PanguBot|Sidetrade|VelenPublicWebCrawler)/i;
const ROBOTS = `# MCP Parts Catalogue
User-agent: GPTBot
User-agent: ChatGPT-User
User-agent: OAI-SearchBot
User-agent: CCBot
User-agent: ClaudeBot
User-agent: Claude-Web
User-agent: anthropic-ai
User-agent: Bytespider
User-agent: PerplexityBot
User-agent: Amazonbot
User-agent: Google-Extended
User-agent: Applebot-Extended
User-agent: meta-externalagent
User-agent: FacebookBot
User-agent: cohere-ai
User-agent: Diffbot
User-agent: ImagesiftBot
User-agent: Omgilibot
User-agent: YouBot
User-agent: Timpibot
User-agent: AI2Bot
User-agent: PanguBot
Disallow: /

User-agent: *
Disallow: /api/
Disallow: /__
Allow: /

Sitemap: https://mcp.incidental.site/sitemap.xml
`;

const H = (type, extra = {}) => ({ "content-type": type, "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin", ...extra });
const html = (s, st = 200, cache = "public, max-age=60") => new Response(s, { status: st, headers: H("text/html; charset=utf-8", { "cache-control": cache }) });
const json = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: H("application/json; charset=utf-8", { "cache-control": "private, max-age=60" }) });

function pickLoc(req) {
  const c = (req.headers.get("cookie") || "").match(/mcp_lang=([a-z-]+)/);
  if (c && LOCS.includes(c[1])) return c[1];
  const al = (req.headers.get("accept-language") || "").toLowerCase();
  for (const part of al.split(",")) {
    const t = part.split(";")[0].trim();
    if (t === "zh-tw" || t === "zh-hk" || t === "zh-hant" || t.startsWith("zh-hant")) return "zh-tw";
    if (t.startsWith("zh")) return "zh-cn";
    const b = t.split("-")[0];
    if (LOCS.includes(b)) return b;
  }
  return DEF;
}

async function getKV(env, k) { const r = await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(k).first(); return r ? r.v : null; }
async function setKV(env, k, v) { await env.DB.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(k, v).run(); }

async function status(env) {
  const m = await getKV(env, "manifest");
  const man = m ? JSON.parse(m) : null;
  const lastOk = await getKV(env, "last_import");
  const gen = man ? man.generated_at : null;
  const ageH = gen ? (Date.now() - Date.parse(gen)) / 3.6e6 : 999;
  return { man, gen, lastOk, stale: ageH > 1.5 };
}

function buildWhere(p) {
  const w = [], b = [];
  if (p.q) { for (const t of p.q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5)) { w.push("q LIKE ?"); b.push("%" + t.replace(/[%_]/g, "") + "%"); } }
  if (p.cat && VOCAB.cats.some(c => c.id === p.cat)) { w.push("cat=?"); b.push(p.cat); }
  if (p.lang) { w.push("lang=?"); b.push(p.lang); }
  if (p.tr) { w.push("tr LIKE ?"); b.push("%" + p.tr + "%"); }
  if (p.only === "new") w.push("is_new=1");
  return { where: w.length ? "WHERE " + w.join(" AND ") : "", b };
}
const ORDER = { total: "total DESC, stars DESC", stars: "stars DESC NULLS LAST, total DESC", recent: "updated DESC", new: "first_seen DESC", sec: "sec_s DESC, total DESC", act: "act_s DESC, total DESC", use: "use_s DESC, total DESC" };
function params(url) {
  const g = k => (url.searchParams.get(k) || "").slice(0, 80);
  const sort = ORDER[g("sort")] ? g("sort") : "total";
  const page = Math.max(1, Math.min(60, parseInt(g("page")) || 1));
  return { q: g("q"), cat: g("cat"), lang: g("lang"), tr: g("tr"), only: g("only"), sort, page };
}
async function list(env, p, n = PAGE) {
  const { where, b } = buildWhere(p);
  const off = (p.page - 1) * n;
  const rows = await env.DB.prepare(`SELECT j FROM servers ${where} ORDER BY ${ORDER[p.sort]} LIMIT ? OFFSET ?`).bind(...b, n, off).all();
  const cnt = await env.DB.prepare(`SELECT COUNT(*) c FROM servers ${where}`).bind(...b).first();
  return { items: rows.results.map(r => JSON.parse(r.j)), total: cnt.c };
}
async function facets(env) {
  const c = await getKV(env, "facets");
  return c ? JSON.parse(c) : { langs: [], trs: [] };
}

function sameOrigin(req, url) {
  const sfs = req.headers.get("sec-fetch-site");
  if (sfs && sfs !== "same-origin") return false;
  const o = req.headers.get("origin") || req.headers.get("referer");
  if (!o) return !!sfs; // browsers always send one of these for fetch(); bare scripts send neither
  try { return new URL(o).host === url.host; } catch { return false; }
}

async function rateLimit(env, req) {
  if (!env.RL) return true;
  const ip = req.headers.get("cf-connecting-ip") || "0";
  const { success } = await env.RL.limit({ key: ip });
  return success;
}

// ---- SQLite-in-Durable-Object store, with a tiny D1-like shim so the rest of the code reads naturally ----
const SCHEMA = `CREATE TABLE IF NOT EXISTS servers(id TEXT PRIMARY KEY, rk INTEGER, total INTEGER, use_s INTEGER, act_s INTEGER, sec_s INTEGER, stars INTEGER, updated TEXT, first_seen TEXT, is_new INTEGER, cat TEXT, lang TEXT, tr TEXT, q TEXT, gen TEXT, j TEXT);
CREATE INDEX IF NOT EXISTS i_total ON servers(total DESC);CREATE INDEX IF NOT EXISTS i_stars ON servers(stars DESC);CREATE INDEX IF NOT EXISTS i_upd ON servers(updated DESC);CREATE INDEX IF NOT EXISTS i_new ON servers(first_seen DESC);CREATE INDEX IF NOT EXISTS i_cat ON servers(cat);
CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);CREATE TABLE IF NOT EXISTS runs(at TEXT, ok INTEGER, msg TEXT);`;
export class Catalog extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.sql = ctx.storage.sql; for (const st of (SCHEMA + ";" + PSCHEMA).split(";").map(x => x.trim()).filter(Boolean)) this.sql.exec(st); }
  async tick(o) { if (this.busy) return { skipped: "tick already running" }; this.busy = true; try { return await new Pipe(this.sql, this.env).tick(o || {}); } finally { this.busy = false; } }
  status() {
    const runs = this.sql.exec("SELECT j FROM pruns ORDER BY at DESC LIMIT 12").toArray().map(r => JSON.parse(r.j));
    const kv = k => (this.sql.exec("SELECT v FROM kv WHERE k=?", k).toArray()[0] || {}).v || null;
    const man = JSON.parse(kv("manifest") || "{}");
    return { now: new Date().toISOString(), snapshot: man.generated_at, method: man.method_version, pipeline: man.pipeline, counts: man.counts, sources: man.sources,
      registry_full_at: kv("reg_full_at"), registry_cursor_active: !!kv("reg_cursor"), github_auth: !!this.env.GH_TOKEN,
      ticks: runs.map(r => ({ at: r.at, ok: r.ok, ms: r.ms, subrequests: r.subrequests, budget: r.budget, registry_inc: r.registry_inc, registry_full: r.registry_full && { pages: r.registry_full.pages, done: r.registry_full.done, skipped: r.registry_full.skipped }, enrich: r.enrich, osv: r.osv, snapshot: r.snapshot, errors: Object.fromEntries(Object.entries(r).filter(([k]) => k.endsWith("_err"))) })) };
  }
  async seed() { // one-time: carry over the last GitHub Actions state (state branch) so enrichment does not start from zero
    const base = "https://raw.githubusercontent.com/SiinXu/mcp-directory/state/";
    const gz = async f => { const r = await fetch(base + f); if (!r.ok) throw new Error(f + " " + r.status); return JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).text()); };
    const out = {};
    const gh = await gz("gh.json.gz"); let n = 0;
    this.ctx.storage.transactionSync(() => { for (const [r, g] of Object.entries(gh)) { if (this.sql.exec("SELECT 1 FROM gh WHERE r=?", r).toArray().length) continue; const miss = g._missing ? 1 : 0; if (!miss) g._src = "graphql"; this.sql.exec("INSERT INTO gh(r,at,v,miss,j) VALUES(?,?,?,?,?)", r, g._at || "", g._v || 1, miss, miss ? "{}" : JSON.stringify(g)); n++; } });
    out.gh = n;
    const s = await gz("gh_search.json.gz"); const nw = new Set((s.new || []).map(x => x.toLowerCase()));
    this.ctx.storage.transactionSync(() => { for (const r of s.all || []) this.sql.exec("INSERT OR IGNORE INTO srch(r,isnew,at) VALUES(?,?,?)", r.toLowerCase(), nw.has(r.toLowerCase()) ? 1 : 0, new Date().toISOString()); });
    out.srch = (s.all || []).length;
    const ref = await gz("reference.json.gz"); this.sql.exec("INSERT INTO kv(k,v) VALUES('reference',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", JSON.stringify(ref)); out.ref = ref.length;
    const osv = await gz("osv.json.gz");
    this.ctx.storage.transactionSync(() => { for (const [k, o] of Object.entries(osv)) this.sql.exec("INSERT OR IGNORE INTO osv(k,at,n,ids) VALUES(?,?,?,?)", k, o.at || "", o.n || 0, JSON.stringify(o.ids || [])); });
    out.osv = Object.keys(osv).length;
    const hist = await gz("stars_hist.json.gz");
    this.ctx.storage.transactionSync(() => { for (const [r, h] of Object.entries(hist)) this.sql.exec("INSERT OR IGNORE INTO hist(r,j) VALUES(?,?)", r, JSON.stringify(h)); });
    out.hist = Object.keys(hist).length;
    return out;
  }
  q(sql, b, mode) { const a = this.sql.exec(sql, ...b).toArray(); return mode === "all" ? { results: a } : mode === "first" ? (a[0] || null) : { ok: true }; }
  batch(list) { this.ctx.storage.transactionSync(() => { for (const [s, b] of list) this.sql.exec(s, ...b).toArray(); }); return { ok: true }; }
}
class Stmt { constructor(db, sql, b = []) { this.db = db; this.sql = sql; this.b = b; } bind(...b) { return new Stmt(this.db, this.sql, b.map(x => x === undefined ? null : x)); } all() { return this.db.stub.q(this.sql, this.b, "all"); } first() { return this.db.stub.q(this.sql, this.b, "first"); } run() { return this.db.stub.q(this.sql, this.b, "run"); } }
function shim(env) { const stub = env.CATALOG.get(env.CATALOG.idFromName("main")); const db = { stub, prepare: sql => new Stmt(db, sql), batch: list => stub.batch(list.map(s => [s.sql, s.b])) }; return db; }

export default {
  async fetch(req, env0, ctx) {
    const env = { ...env0, DB: shim(env0) };
    const url = new URL(req.url);
    const ua = req.headers.get("user-agent") || "";
    const path = url.pathname;
    if (path === "/robots.txt") return new Response(ROBOTS, { headers: H("text/plain; charset=utf-8", { "cache-control": "public, max-age=3600" }) });
    if (AI_BOTS.test(ua)) return new Response("AI crawlers are not permitted on this site. See /robots.txt\n", { status: 403, headers: H("text/plain; charset=utf-8") });
    if (path === "/__import") {
      if (!env.CRON_KEY || req.headers.get("x-cron-key") !== env.CRON_KEY) return new Response("no", { status: 403 });
      const r = await importData(env, true); return json(r);
    }
    if (path === "/__tick" || path === "/__seed") {
      if (!env.CRON_KEY || req.headers.get("x-cron-key") !== env.CRON_KEY) return new Response("no", { status: 403 });
      const stub = env0.CATALOG.get(env0.CATALOG.idFromName("main"));
      if (path === "/__seed") return json(await stub.seed());
      const o = {}; for (const k of ["regPages"]) if (url.searchParams.get(k)) o[k] = +url.searchParams.get(k);
      for (const k of ["noEnrich", "forceBuild"]) if (url.searchParams.get(k)) o[k] = true;
      return json(await stub.tick(o));
    }
    if (path === "/status.json") {
      const stub = env0.CATALOG.get(env0.CATALOG.idFromName("main"));
      return new Response(JSON.stringify(await stub.status(), null, 1), { headers: H("application/json; charset=utf-8", { "cache-control": "no-store" }) });
    }
    if (path.startsWith("/fonts/") || path.startsWith("/assets/") || path === "/favicon.svg") return env.ASSETS.fetch(req);
    if (path === "/sitemap.xml") return sitemap(env, url);
    if (path.startsWith("/api/")) {
      if (!sameOrigin(req, url)) return json({ ok: false, err: "same-origin only" }, 403);
      if (!(await rateLimit(env, req))) return json({ ok: false, err: "rate limited: 60 requests per minute" }, 429);
      const loc = LOCS.includes(url.searchParams.get("loc")) ? url.searchParams.get("loc") : DEF;
      if (path === "/api/list") {
        const p = params(url); const r = await list(env, p);
        return json({ ok: true, total: r.total, page: p.page, pages: Math.ceil(r.total / PAGE), html: r.items.map((s, i) => renderCard(s, loc, I18N, VOCAB, (p.page - 1) * PAGE + i)).join("") });
      }
      const m = path.match(/^\/api\/s\/([a-z0-9-]+)$/);
      if (m) {
        const r = await env.DB.prepare("SELECT j FROM servers WHERE id=?").bind(m[1]).first();
        if (!r) return json({ ok: false }, 404);
        const st = await status(env);
        return json({ ok: true, html: renderDetail(JSON.parse(r.j), loc, I18N, VOCAB, { modal: true, gen: st.gen }) });
      }
      return json({ ok: false }, 404);
    }
    if (path === "/" || path === "") {
      return new Response(null, { status: 302, headers: { location: "/" + pickLoc(req) + "/" + url.search, vary: "accept-language, cookie", "cache-control": "no-store" } });
    }
    const seg = path.split("/").filter(Boolean);
    const loc = seg[0];
    if (!LOCS.includes(loc)) return notFound(env, DEF);
    if (!path.endsWith("/")) return Response.redirect(url.origin + path + "/" + url.search, 301);
    const st = await status(env);
    const fc = await facets(env);
    const ctxR = { loc, I: I18N, V: VOCAB, st, fc, url };
    if (seg.length === 1) {
      const p = params(url);
      const r = await list(env, p);
      const plain = !p.q && !p.cat && !p.lang && !p.tr && p.page === 1;
      const feat = plain ? (await list(env, { sort: "total", page: 1 }, 5)).items : null;
      const newest = plain ? (await list(env, { sort: "new", page: 1 }, 8)).items : null;
      return html(renderPage("home", ctxR, { p, r, pageSize: PAGE, feat: feat && feat.length >= 5 ? feat : null, newest }));
    }
    if (seg[1] === "ranking" && seg.length === 2) {
      const by = ["total", "use", "act", "sec", "stars"].includes(url.searchParams.get("by")) ? url.searchParams.get("by") : "total";
      const r = await list(env, { sort: by, page: 1 }, 100);
      return html(renderPage("ranking", ctxR, { by, r }));
    }
    if (seg[1] === "about" && seg.length === 2) return html(renderPage("about", ctxR, {}));
    if (seg[1] === "s" && seg.length === 3) {
      const r = await env.DB.prepare("SELECT j FROM servers WHERE id=?").bind(seg[2]).first();
      if (!r) return html(renderPage("missing", ctxR, {}), 404);
      return html(renderPage("detail", ctxR, { s: JSON.parse(r.j) }));
    }
    return notFound(env, loc);
  },
  async scheduled(ev, env0, ctx) { const stub = env0.CATALOG.get(env0.CATALOG.idFromName("main")); ctx.waitUntil(stub.tick({}).then(r => console.log("tick", JSON.stringify(r).slice(0, 2000)))); },
};

async function notFound(env, loc) {
  return html(`<!doctype html><meta charset=utf-8><title>404</title><p style="font-family:sans-serif;padding:2rem">404 · <a href="/${loc}/">MCP</a></p>`, 404);
}

async function sitemap(env, url) {
  const o = "https://mcp.incidental.site";
  const rows = await env.DB.prepare("SELECT id FROM servers ORDER BY total DESC LIMIT 300").all();
  let x = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">';
  const alt = p => LOCS.map(l => `<xhtml:link rel="alternate" hreflang="${l === "zh-cn" ? "zh-Hans" : l === "zh-tw" ? "zh-Hant" : l}" href="${o}/${l}${p}"/>`).join("");
  for (const p of ["/", "/ranking/", "/about/", ...rows.results.map(r => `/s/${r.id}/`)]) for (const l of LOCS) x += `<url><loc>${o}/${l}${p}</loc>${alt(p)}</url>`;
  return new Response(x + "</urlset>", { headers: H("application/xml", { "cache-control": "public, max-age=3600" }) });
}

// ---------- manual fallback only: import a snapshot from the `data` branch (/__import). The cron no longer uses this. ----------
async function importData(env, force) {
  const base = env.DATA_BASE;
  const log = async (ok, msg) => { await env.DB.prepare("INSERT INTO runs(at,ok,msg) VALUES(?,?,?)").bind(new Date().toISOString(), ok ? 1 : 0, msg.slice(0, 500)).run(); await env.DB.prepare("DELETE FROM runs WHERE rowid NOT IN (SELECT rowid FROM runs ORDER BY at DESC LIMIT 200)").run(); };
  try {
    const mr = await fetch(base + "manifest.json?t=" + Date.now(), { cf: { cacheTtl: 0 } });
    if (!mr.ok) throw new Error("manifest HTTP " + mr.status);
    const man = await mr.json();
    const prev = await getKV(env, "gen");
    if (!force && prev === man.generated_at) { await setKV(env, "last_check", new Date().toISOString()); await log(true, "no new snapshot (" + man.generated_at + ")"); return { ok: true, same: true }; }
    const old = JSON.parse((await getKV(env, "shard_hashes")) || "{}");
    const gen = man.generated_at; let n = 0, changed = 0; const langs = {}, trs = {};
    const ids = [];
    for (const sh of man.shards) {
      const r = await fetch(base + sh.f + "?h=" + sh.h);
      if (!r.ok) throw new Error(sh.f + " HTTP " + r.status);
      const items = await r.json();
      for (const s of items) { ids.push(s.id); if (s.lang) langs[s.lang] = (langs[s.lang] || 0) + 1; for (const t of s.transport || []) trs[t] = (trs[t] || 0) + 1; }
      n += items.length;
      const stmt = env.DB.prepare("INSERT INTO servers(id,rk,total,use_s,act_s,sec_s,stars,updated,first_seen,is_new,cat,lang,tr,q,gen,j) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET rk=excluded.rk,total=excluded.total,use_s=excluded.use_s,act_s=excluded.act_s,sec_s=excluded.sec_s,stars=excluded.stars,updated=excluded.updated,first_seen=excluded.first_seen,is_new=excluded.is_new,cat=excluded.cat,lang=excluded.lang,tr=excluded.tr,q=excluded.q,gen=excluded.gen,j=excluded.j");
      if (old[sh.f] === sh.h && !force) { await env.DB.prepare(`UPDATE servers SET gen=? WHERE id IN (${items.map(() => "?").join(",")})`).bind(gen, ...items.map(s => s.id)).run(); continue; }
      changed++;
      const batch = items.map(s => stmt.bind(s.id, s.rank, s.score.total, s.score.use, s.score.act, s.score.sec, s.stars ?? null, s.updated || "", s.first_seen || "", s.is_new ? 1 : 0, s.cat, s.lang || "", (s.transport || []).join(","),
        [s.name, s.name_ascii, s.author, s.reg, s.desc, s.cat, (s.caps || []).join(" "), (s.signals && s.signals.topics || []).join(" ")].join(" ").toLowerCase(), gen, JSON.stringify(s)));
      for (let i = 0; i < batch.length; i += 50) await env.DB.batch(batch.slice(i, i + 50));
    }
    await env.DB.prepare("DELETE FROM servers WHERE gen<>?").bind(gen).run();
    const hs = {}; for (const sh of man.shards) hs[sh.f] = sh.h;
    await setKV(env, "shard_hashes", JSON.stringify(hs));
    await setKV(env, "gen", gen);
    await setKV(env, "manifest", JSON.stringify(man));
    const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 14).map(e => e[0]);
    await setKV(env, "facets", JSON.stringify({ langs: top(langs), trs: top(trs) }));
    await setKV(env, "last_import", new Date().toISOString());
    await log(true, `imported ${n} servers, ${changed}/${man.shards.length} shards changed, snapshot ${gen}`);
    return { ok: true, n, changed };
  } catch (e) {
    await log(false, "import failed, keeping previous snapshot: " + e.message);
    return { ok: false, err: e.message };
  }
}
