// Server-side rendering. Industrial parts-catalogue / product-manual style.
import { partArt, heroArt } from "./art.js";
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const HAN = /[\u3400-\u9fff\uf900-\ufaff]/, KANA = /[\u3040-\u30ff]/;
const ZH = l => l === "zh-cn" || l === "zh-tw";
// source text allowed on this locale? (non-Chinese pages never show Chinese text; ja may show Japanese with kanji)
const okText = (s, l) => !s || ZH(l) || !HAN.test(s) || (l === "ja" && KANA.test(s));
const t = (I, k, l, v = {}) => { let s = (I[k] && I[k][l]) || (I[k] && I[k].en) || k; for (const x in v) s = s.split("{" + x + "}").join(v[x]); return s; };
const fmtN = (n, l) => n == null ? "—" : new Intl.NumberFormat(l, { notation: n >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(n);
const dLoc = l => l === "zh-cn" ? "zh-CN" : l === "zh-tw" ? "zh-TW" : l;
function ago(iso, l) {
  if (!iso) return "—";
  const s = (Date.parse(iso) - Date.now()) / 1000, rtf = new Intl.RelativeTimeFormat(dLoc(l), { numeric: "auto" });
  const a = Math.abs(s);
  if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
  if (a < 86400 * 45) return rtf.format(Math.round(s / 86400), "day");
  if (a < 86400 * 500) return rtf.format(Math.round(s / 86400 / 30), "month");
  return rtf.format(Math.round(s / 86400 / 365), "year");
}
const dfmt = (iso, l) => iso ? new Intl.DateTimeFormat(dLoc(l), { dateStyle: "medium" }).format(new Date(iso)) : "—";
const time = (iso, l) => iso ? `<time datetime="${esc(iso)}" data-ago>${esc(ago(iso, l))}</time>` : "—";
const partNo = i => String(i + 1).padStart(4, "0");
const catLabel = (V, id, l) => (V.cats.find(c => c.id === id) || V.cats[V.cats.length - 1]).label[l];
const nameOf = (s, l) => okText(s.name, l) ? s.name : s.name_ascii;
const authorOf = (s, l) => okText(s.author, l) ? s.author : "";

// ---- wireframe drawings (engineering line art), one per category family ----
const ICON = {
  dev: '<path d="M14 40l26-15 26 15-26 15z M14 40v12l26 15 26-15V40 M40 55v12"/><path d="M30 38l-6 3 6 3 M50 38l6 3-6 3 M43 35l-6 12" />',
  data: '<ellipse cx="40" cy="22" rx="22" ry="8"/><path d="M18 22v34c0 4.4 9.8 8 22 8s22-3.6 22-8V22 M18 34c0 4.4 9.8 8 22 8s22-3.6 22-8 M18 45c0 4.4 9.8 8 22 8s22-3.6 22-8"/>',
  web: '<circle cx="40" cy="40" r="24"/><ellipse cx="40" cy="40" rx="10" ry="24"/><path d="M16 40h48 M20 28h40 M20 52h40"/>',
  browser: '<path d="M12 18h56v44H12z M12 27h56"/><circle cx="18" cy="22.5" r="1.6"/><circle cx="24" cy="22.5" r="1.6"/><path d="M38 38l14 6-6 2-2 6z"/>',
  cloud: '<path d="M22 54h36a10 10 0 0 0 0-20 14 14 0 0 0-27-3 11 11 0 0 0-9 23z"/><path d="M30 62v6 M40 62v6 M50 62v6 M26 68h28"/>',
  productivity: '<path d="M22 12h26l12 12v44H22z M48 12v12h12"/><path d="M29 34h22 M29 42h22 M29 50h14"/>',
  comms: '<path d="M12 20h56v32H32l-12 10V52h-8z"/><path d="M12 20l28 18 28-18"/>',
  finance: '<path d="M14 26l26-12 26 12z M18 30v26 M30 30v26 M50 30v26 M62 30v26 M12 60h56 M12 66h56"/>',
  ai: '<path d="M26 26h28v28H26z"/><path d="M32 26v-8 M40 26v-8 M48 26v-8 M32 54v8 M40 54v8 M48 54v8 M26 32h-8 M26 40h-8 M26 48h-8 M54 32h8 M54 40h8 M54 48h8"/><path d="M33 33h14v14H33z"/>',
  memory: '<path d="M16 22l24-10 24 10-24 10z M16 22v10l24 10 24-10V22 M16 32v10l24 10 24-10V32 M16 42v10l24 10 24-10V42"/>',
  media: '<path d="M14 18h52v44H14z"/><path d="M14 52l14-14 12 12 8-8 18 18"/><circle cx="50" cy="30" r="5"/>',
  security: '<path d="M40 12l22 8v18c0 14-10 24-22 28-12-4-22-14-22-28V20z"/><path d="M31 40l7 7 12-14"/>',
  analytics: '<path d="M14 64h52 M14 64V14"/><path d="M22 56V44 M32 56V34 M42 56V40 M52 56V24"/><path d="M20 40l12-12 10 6 14-16"/>',
  maps: '<path d="M12 20l18-6 20 6 18-6v46l-18 6-20-6-18 6z M30 14v46 M50 20v46"/>',
  science: '<path d="M32 12h16 M35 12v18L20 60c-1.5 3 .5 6 4 6h32c3.5 0 5.5-3 4-6L45 30V12"/><path d="M26 50h28"/>',
  files: '<path d="M12 22h20l5 6h31v34H12z M12 32h56"/>',
  other: '<path d="M40 12v10 M40 58v10 M12 40h10 M58 40h10"/><circle cx="40" cy="40" r="16"/><circle cx="40" cy="40" r="6"/>',
};
const icon = (cat, cls = "wire") => `<svg class="${cls}" viewBox="0 0 80 80" aria-hidden="true" focusable="false"><g>${ICON[cat] || ICON.other}</g><path class="dim" d="M6 74h68 M6 71v6 M74 71v6"/></svg>`;

function meter(label, v, cls = "") {
  const seg = Math.round((v || 0) / 10);
  return `<div class="meter ${cls}"><span class="ml">${esc(label)}</span><span class="bar" aria-hidden="true">${Array.from({ length: 10 }, (_, i) => `<i${i < seg ? ' class="on"' : ""}></i>`).join("")}</span><b class="mv">${v ?? 0}</b></div>`;
}

export function renderCard(s, l, I, V, idx) {
  const n = nameOf(s, l), au = authorOf(s, l), href = `/${l}/s/${s.id}/`;
  const flags = [s.is_new ? `<span class="flag new">${t(I, "new", l)}</span>` : "", s.archived ? `<span class="flag warn">${t(I, "archived", l)}</span>` : "", s.deprecated ? `<span class="flag warn">${t(I, "deprecated", l)}</span>` : ""].join("");
  return `<article class="card" data-id="${esc(s.id)}">
<header class="c-top"><span class="no">${t(I, "partno", l)} <b>${partNo((s.rank || idx + 1) - 1)}</b></span><span class="c-cat">${esc(catLabel(V, s.cat, l))}</span></header>
<div class="c-fig">${partArt(s.cat, s.id)}<span class="c-total" title="${esc(t(I, "total", l))}"><b>${s.score.total}</b><small>/100</small></span></div>
<h3 class="c-name"><a class="card-link" href="${href}" data-open="${esc(s.id)}">${esc(n)}</a></h3>
<p class="c-by">${au ? esc(au) : "&nbsp;"}${flags}</p>
<p class="c-ol">${esc(s.ol[l] || s.ol.en)}</p>
<div class="meters">${meter(t(I, "use", l), s.score.use)}${meter(t(I, "act", l), s.score.act)}${meter(t(I, "sec", l), s.score.sec)}</div>
<dl class="spec"><div><dt>${t(I, "stars", l)}</dt><dd>${fmtN(s.stars, dLoc(l))}</dd></div><div><dt>${t(I, "upd", l)}</dt><dd>${time(s.updated, l)}</dd></div><div><dt>${t(I, "tr", l)}</dt><dd>${esc((s.transport || []).join(" · ") || (s.lang || "—"))}</dd></div></dl>
</article>`;
}

function sigRows(s, l, I) {
  const g = s.signals || {}, R = [];
  const row = (k, v) => R.push(`<tr><th scope="row">${esc(t(I, k, l))}</th><td>${v}</td></tr>`);
  const yn = b => b ? t(I, "yes", l) : t(I, "no", l);
  if (g.pushed) row("sig_pushed", `${time(g.pushed, l)} <small>${esc(dfmt(g.pushed, l))}</small>`);
  if (g.commits90 != null) row("sig_c90", esc(g.commits90));
  if ("release" in g) row("sig_rel", g.release ? time(g.release, l) : "—");
  if (g.open_issues != null) row("sig_iss", `${g.closed_issues} / ${g.open_issues + g.closed_issues}`);
  if (g.stars != null) row("stars", fmtN(g.stars, dLoc(l)) + (g.stars_7d != null ? ` <small>${esc(t(I, "s7", l, { n: g.stars_7d }))}</small>` : g.stars_first ? ` <small>${esc(t(I, "s7wait", l, { d: dfmt(g.stars_first, l) }))}</small>` : ""));
  if ("license" in g) row("sig_lic", esc(g.license || "—"));
  row("sig_pub", esc(t(I, "pub_" + (g.publisher || "none"), l)));
  if ("registry_status" in g) row("sig_status", esc(g.registry_status));
  if ("archived" in g) row("sig_arch", yn(g.archived));
  if ("security_policy" in g) row("sig_secpol", yn(g.security_policy));
  if ("lockfile" in g) row("sig_lock", g.lockfile && g.lockfile.length ? esc(g.lockfile.join(", ")) : t(I, "no", l));
  if ("dep_updates" in g) row("sig_dep", g.dep_updates ? esc(g.dep_updates) : t(I, "no", l));
  if ("security_scan" in g) row("sig_scan", g.security_scan && g.security_scan.length ? esc(g.security_scan.join(", ")) : t(I, "no", l));
  row("sig_osv", "known_vulns" in g ? (g.known_vulns ? `<span class="warn-t">${g.known_vulns}</span> ${(g.osv_ids || []).map(id => `<a href="https://osv.dev/vulnerability/${esc(id)}" rel="noopener" target="_blank">${esc(id)}</a>`).join(" ")}` : "0") : esc(t(I, "na", l)));
  return R.join("");
}

export function renderDetail(s, l, I, V, o = {}) {
  const n = nameOf(s, l), au = authorOf(s, l);
  const inst = s.install ? JSON.stringify({ mcpServers: { [s.id.slice(0, 40)]: s.install } }, null, 2) : null;
  const desc = okText(s.desc, l) ? `<blockquote class="src-desc" cite="${esc(s.repo || "")}"><p>${esc(s.desc)}</p><footer>— ${au ? esc(au) : ""}${s.repo ? `, <a href="${esc(s.repo)}" rel="noopener" target="_blank">${esc(s.repo.replace(/^https?:\/\//, ""))}</a>` : ""}</footer></blockquote>` : `<p class="muted">${esc(t(I, "hannote", l))}</p>`;
  const links = [s.repo && `<a class="btn" href="${esc(s.repo)}" rel="noopener" target="_blank" data-out>${t(I, "repo", l)} ↗</a>`, s.home && `<a class="btn ghost" href="${esc(s.home)}" rel="noopener" target="_blank" data-out>${t(I, "home", l)} ↗</a>`, s.reg && `<a class="btn ghost" href="https://registry.modelcontextprotocol.io/v0/servers?search=${encodeURIComponent(s.reg)}&version=latest" rel="noopener" target="_blank" data-out>${t(I, "regentry", l)} ↗</a>`].filter(Boolean).join("");
  return `<div class="detail">
<div class="d-head"><div class="d-fig">${partArt(s.cat, s.id)}</div><div>
<p class="no">${t(I, "partno", l)} <b>${partNo((s.rank || 1) - 1)}</b> · ${esc(catLabel(V, s.cat, l))}${s.is_new ? ` · <span class="flag new">${t(I, "new", l)}</span>` : ""}</p>
<h2 class="d-name" id="d-title">${esc(n)}</h2>
<p class="c-by">${au && s.author_url ? `<a href="${esc(s.author_url)}" rel="noopener" target="_blank">${esc(au)}</a>` : esc(au)}${s.reg ? ` · <code>${esc(s.reg)}</code>` : ""}${s.version ? ` · v${esc(s.version)}` : ""}</p>
</div><div class="d-total"><b>${s.score.total}</b><small>${t(I, "total", l)}</small></div></div>
<section class="d-sec"><h3><span class="callout">01</span>${t(I, "oneline", l)}</h3><p class="d-ol">${esc(s.ol[l] || s.ol.en)}</p>${s.needs_secret ? `<p class="flag warn">${t(I, "secret", l)}${s.env && s.env.length ? `: <code>${esc(s.env.join(", "))}</code>` : ""}</p>` : ""}</section>
<section class="d-sec"><h3><span class="callout">02</span>${t(I, "srcdesc", l)}</h3>${desc}<div class="links">${links}</div></section>
<section class="d-sec"><h3><span class="callout">03</span>${t(I, "install", l)}</h3>${inst ? `<div class="code"><pre><code>${esc(inst)}</code></pre><button class="copy" type="button" data-copy data-done="${esc(t(I, "copied", l))}">${t(I, "copy", l)}</button></div>` : `<p class="muted">${esc(t(I, "noinst", l))}</p>`}</section>
<section class="d-sec"><h3><span class="callout">04</span>${t(I, "signals", l)}</h3>
<div class="meters big">${meter(t(I, "use", l), s.score.use)}${meter(t(I, "act", l), s.score.act)}${meter(t(I, "sec", l), s.score.sec)}</div>
${s.score.act_limited ? `<p class="muted">${esc(t(I, "limited", l))}</p>` : ""}
<table class="sig">${sigRows(s, l, I)}</table>
<p class="muted">${t(I, "sources", l)}: ${(s.src || []).map(x => `<a href="${esc(x.u)}" rel="noopener" target="_blank">${esc(t(I, "src_" + x.k, l))}</a>`).join(" · ")} · <a href="/${l}/about/">${t(I, "nav_about", l)}</a></p>
<p class="muted">${esc(t(I, "credit", l, { a: au || s.reg || "" }))}</p>
</section>
${o.modal ? `<p class="d-full"><a class="btn" href="/${l}/s/${esc(s.id)}/">${t(I, "full", l)} →</a></p>` : ""}
</div>`;
}

export function renderRanking(r, l, I, V, by) {
  const ax = { total: "s_total", use: "use", act: "act", sec: "sec", stars: "s_stars" };
  const tabs = Object.keys(ax).map(k => `<a class="chip${k === by ? " on" : ""}" href="?by=${k}" ${k === by ? 'aria-current="page"' : ""}>${t(I, ax[k], l)}</a>`).join("");
  const rows = r.items.map((s, i) => `<tr class="rrow" data-id="${esc(s.id)}"><td class="no"><b>${partNo(i)}</b></td><td class="rn"><a class="card-link" href="/${l}/s/${s.id}/" data-open="${esc(s.id)}">${esc(nameOf(s, l))}</a><small>${esc(authorOf(s, l))} · ${esc(catLabel(V, s.cat, l))}</small></td><td class="num">${s.score.use}</td><td class="num">${s.score.act}</td><td class="num">${s.score.sec}</td><td class="num tot">${s.score.total}</td><td class="num">${fmtN(s.stars, dLoc(l))}</td></tr>`).join("");
  return `<section class="wrap rank"><h1 class="h-sec"><span class="callout">R</span>${t(I, "rank_title", l)}</h1><p class="lede">${esc(t(I, "rank_sub", l, { n: r.items.length, axis: t(I, ax[by], l) }))}</p><nav class="chips" aria-label="${esc(t(I, "sort", l))}">${tabs}</nav>
<div class="tbl"><table><thead><tr><th>${t(I, "rank_col", l)}</th><th>${t(I, "server", l)}</th><th>${t(I, "use", l)}</th><th>${t(I, "act", l)}</th><th>${t(I, "sec", l)}</th><th>${t(I, "total", l)}</th><th>${t(I, "stars", l)}</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

export function renderAbout(l, I, st) {
  const A = I.about || {};
  const sec = (n, k) => `<section class="ab"><h2><span class="callout">${n}</span>${esc((A[k + "_h"] || {})[l] || "")}</h2>${((A[k] || {})[l] || "").split("\n").map(p => `<p>${esc(p)}</p>`).join("")}</section>`;
  const runs = st.man && st.man.runs ? st.man.runs.slice(0, 12).map(r => `<tr><td>${time(r.at, l)}</td><td>${Object.entries(r.steps).map(([k, v]) => `<span class="${v ? "ok" : "bad"}">${esc(k)}</span>`).join(" ")}</td><td class="num">${r.counts ? fmtN(r.counts.listed, dLoc(l)) : "—"}</td></tr>`).join("") : "";
  return `<section class="wrap about"><h1 class="h-sec"><span class="callout">M</span>${t(I, "nav_about", l)}</h1>
${sec("01", "src")}${sec("02", "use")}${sec("03", "act")}${sec("04", "sec")}${sec("05", "total")}${sec("06", "ol")}${sec("07", "lim")}
<section class="ab"><h2><span class="callout">08</span>${t(I, "jobs", l)}</h2><div class="tbl"><table><tbody>${runs}</tbody></table></div></section></section>`;
}

const FONTS = `<link rel="preload" href="/fonts/unbounded-latin-700-normal.woff2" as="font" type="font/woff2" crossorigin>`;
export function renderPage(kind, c, d) {
  const { loc: l, I, V, st, fc, url } = c;
  const man = st.man || { counts: {}, generated_at: null };
  const path = url.pathname.replace(/^\/[a-z-]+\//, "/");
  const langMenu = V.locales.map(x => `<a href="/${x}${path}${url.search}" hreflang="${x}" lang="${x === "zh-cn" ? "zh-Hans" : x === "zh-tw" ? "zh-Hant" : x}" ${x === l ? 'aria-current="true"' : ""} data-lang="${x}">${esc(x === "ja" && l !== "ja" ? "にほんご" : I.lname[x])}</a>`).join("");
  const htmlLang = l === "zh-cn" ? "zh-Hans" : l === "zh-tw" ? "zh-Hant" : l;
  let title = t(I, "site", l), body = "", desc = t(I, "sub", l, { n: fmtN(man.counts.registry_entries, dLoc(l)), m: fmtN(man.counts.listed, dLoc(l)) });
  const stale = st.stale && st.gen ? `<div class="stale" role="status">${esc(t(I, "stale", l, { t: dfmt(st.gen, l) + " " + new Date(st.gen).toISOString().slice(11, 16) + " UTC" }))}</div>` : "";
  if (kind === "home") {
    const p = d.p, r = d.r;
    const opt = (v, cur, lab) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(lab)}</option>`;
    const cats = V.cats.map(x => opt(x.id, p.cat, x.label[l] + (man.cats && man.cats[x.id] ? ` (${man.cats[x.id]})` : ""))).join("");
    const pages = Math.ceil(r.total / d.pageSize);
    const nextQ = new URLSearchParams(url.search); nextQ.set("page", p.page + 1);
    body = `<section class="hero wrap">
<div class="h-copy"><p class="spec-strip"><span>CAT. MCP-${new Date().getUTCFullYear()}</span><span>REV. ${esc((man.generated_at || "").slice(0, 10))}</span><span>${esc(t(I, "updated", l, { t: "" }))}${time(man.generated_at, l)}</span></p>
<h1 class="h1"><span>${esc(t(I, "h1a", l))}</span> <span class="o">${esc(t(I, "h1b", l))}</span></h1>
<p class="lede">${esc(desc)}</p>
<dl class="stats band"><div><dt>${t(I, "indexed", l)}</dt><dd>${fmtN(man.counts.registry_entries, dLoc(l))}</dd></div><div><dt>${t(I, "ranked", l)}</dt><dd>${fmtN(man.counts.listed, dLoc(l))}</dd></div><div><dt>${t(I, "newn", l)}</dt><dd>${fmtN(man.counts.new, dLoc(l))}</dd></div></dl></div>
<div class="tblock" aria-hidden="true"><span>DWG<b>MCP-CAT</b></span><span>SCALE<b>1 : 1</b></span><span>SHEET<b>01 / 04</b></span><span>REV<b>${esc((man.generated_at || "").slice(0, 10))}</b></span></div><figure class="h-fig" aria-hidden="true">${heroArt([t(I, "srcdesc", l).length < 0 ? "" : "Registry", t(I, "act", l), t(I, "use", l), t(I, "sec", l)].map(esc))}</figure></section>
${d.feat ? featured(d.feat, l, I, V) : ""}${d.newest ? newRail(d.newest, l, I, V) : ""}${!p.q && !p.cat ? catBento(man, l, I, V) : ""}
<section class="wrap cat-wrap" id="catalogue"><h2 class="h-sec"><span class="callout">04</span>${t(I, "nav_cat", l)}</h2>
<form class="tools" method="get" action="" role="search">
<label class="srch"><span class="sr">${t(I, "search", l)}</span><input type="search" name="q" value="${esc(p.q)}" placeholder="${esc(t(I, "search", l))}" autocomplete="off" maxlength="80"><kbd>/</kbd></label>
<label><span class="sr">${t(I, "cat", l)}</span><select name="cat"><option value="">${t(I, "all_cats", l)}</option>${cats}</select></label>
<label><span class="sr">${t(I, "lang", l)}</span><select name="lang"><option value="">${t(I, "all_langs", l)}</option>${(fc.langs || []).map(x => opt(x, p.lang, x)).join("")}</select></label>
<label><span class="sr">${t(I, "tr", l)}</span><select name="tr"><option value="">${t(I, "any_tr", l)}</option>${(fc.trs || []).map(x => opt(x, p.tr, x)).join("")}</select></label>
<label><span class="sr">${t(I, "sort", l)}</span><select name="sort">${opt("total", p.sort, t(I, "s_total", l))}${opt("stars", p.sort, t(I, "s_stars", l))}${opt("recent", p.sort, t(I, "s_recent", l))}${opt("new", p.sort, t(I, "s_new", l))}${opt("sec", p.sort, t(I, "s_sec", l))}${opt("act", p.sort, t(I, "s_act", l))}</select></label>
<noscript><button class="btn" type="submit">OK</button></noscript>
</form>
<p class="count" aria-live="polite"><b>${esc(t(I, "results", l, { n: fmtN(r.total, dLoc(l)) }))}</b></p>
<div class="grid" id="grid">${r.items.length ? r.items.map((s, i) => renderCard(s, l, I, V, (p.page - 1) * d.pageSize + i)).join("") : `<p class="none">${t(I, "none", l)}</p>`}</div>
${p.page < pages ? `<p class="more-wrap"><a class="btn more" id="more" href="?${esc(nextQ.toString())}" data-page="${p.page + 1}" data-pages="${pages}">${t(I, "more", l)}</a></p>` : ""}
</section>`;
  } else if (kind === "ranking") { title = t(I, "rank_title", l) + " · " + title; body = renderRanking(d.r, l, I, V, d.by); }
  else if (kind === "about") { title = t(I, "nav_about", l) + " · " + title; body = renderAbout(l, I, st); }
  else if (kind === "detail") { title = nameOf(d.s, l) + " · " + title; desc = d.s.ol[l] || desc; body = `<section class="wrap page-detail"><p><a href="/${l}/">← ${t(I, "back", l)}</a></p>${renderDetail(d.s, l, I, V, { gen: st.gen })}</section>`; }
  else { body = `<section class="wrap"><p class="none">${t(I, "notfound", l)}</p><p><a class="btn" href="/${l}/">${t(I, "back", l)}</a></p></section>`; }
  const navA = (k, h) => `<a href="/${l}${h}"${path === h ? ' aria-current="page"' : ""}>${t(I, k, l)}</a>`;
  const alt = V.locales.map(x => `<link rel="alternate" hreflang="${x === "zh-cn" ? "zh-Hans" : x === "zh-tw" ? "zh-Hant" : x}" href="https://mcp.incidental.site/${x}${path}">`).join("");
  return `<!doctype html><html lang="${htmlLang}" data-loc="${l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="https://mcp.incidental.site/${l}${path}">${alt}
<meta name="color-scheme" content="light dark"><meta name="theme-color" content="#E5E5E1" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#1B1D1A" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">${FONTS}<link rel="stylesheet" href="/assets/app.css?v=${ASSET_V}">
<script>try{var m=localStorage.getItem("mcp_theme");if(m)document.documentElement.dataset.theme=m}catch(e){}</script>
<script defer src="https://stats.incidental.site/events.js" data-site="mcp"></script>
</head><body class="k-${kind}"><a class="skip" href="#main">${t(I, "skip", l)}</a>
<header class="top"><div class="wrap top-in"><a class="logo" href="/${l}/"><span class="mark" aria-hidden="true">MCP</span><span class="ln">${esc(t(I, "site", l))}</span></a>
<nav class="nav">${navA("nav_cat", "/")}${navA("nav_rank", "/ranking/")}${navA("nav_about", "/about/")}</nav>
<div class="tb"><details class="lang"><summary aria-label="${esc(t(I, "language", l))}"><svg class="globe" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/></svg> ${esc(I.lname[l])}</summary><div class="lang-menu">${langMenu}</div></details>
<button class="theme" type="button" aria-label="${esc(t(I, "theme", l))}" title="${esc(t(I, "theme", l))}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5"/><path d="M12 7v10" /><path d="M12 7a5 5 0 0 1 0 10z" fill="currentColor"/></svg></button></div></div></header>
${stale}<main id="main">${body}</main>
<footer class="foot"><div class="wrap"><p>${esc(t(I, "foot", l))}</p><p class="mono">${esc(t(I, "updated", l, { t: "" }))}${time(man.generated_at, l)} · <a href="https://github.com/SiinXu/mcp-directory" rel="noopener" target="_blank">GitHub</a> · <a href="/${l}/about/">${t(I, "nav_about", l)}</a></p></div></footer>
<div class="modal" id="modal" hidden><div class="m-back" data-close></div><div class="m-box" role="dialog" aria-modal="true" aria-labelledby="d-title" tabindex="-1"><button class="m-x" type="button" data-close aria-label="${esc(t(I, "close", l))}">×</button><div class="m-body" id="m-body"></div></div></div>
<script src="/assets/app.js?v=${ASSET_V}" defer></script></body></html>`;
}
const ASSET_V = "73e9e16144";
function heroSvg(I, l) {
  const lab = k => esc(t(I, k, l));
  return `<svg viewBox="0 0 520 420" class="hero-svg"><g class="grid-lines">${Array.from({ length: 14 }, (_, i) => `<path d="M${i * 40} 0V420"/>`).join("")}${Array.from({ length: 11 }, (_, i) => `<path d="M0 ${i * 40}H520"/>`).join("")}</g>
<g class="draw">
<path d="M120 250l110-64 110 64-110 64z"/><path d="M120 250v40l110 64 110-64v-40"/><path d="M230 314v40"/>
<path d="M170 222l60-35 60 35-60 35z" class="thin"/>
<path d="M200 150l30-17 30 17v-46l-30-17-30 17z"/><path d="M200 104l30 17 30-17 M230 121v46"/>
<path d="M214 70v-30 M246 70v-30" /><path d="M208 40h12v-10h-12z M240 40h12v-10h-12z"/>
<path d="M230 186v-20" class="dash"/>
<path d="M360 150l60-35 60 35-60 35z"/><path d="M360 150v30l60 35 60-35v-30"/><circle cx="420" cy="150" r="14"/>
<path d="M340 250h40l20-40" class="dash"/><path d="M100 120h40l40 40" class="dash"/>
<path d="M60 330l40-23 40 23-40 23z"/><path d="M60 330v20l40 23 40-23v-20"/>
</g>
<g class="callouts"><circle cx="86" cy="120" r="15"/><text x="86" y="125">01</text><circle cx="326" cy="250" r="15"/><text x="326" y="255">02</text><circle cx="420" cy="88" r="15"/><text x="420" y="93">03</text></g>
<g class="labels"><text x="40" y="96">${lab("use")}</text><text x="296" y="284">${lab("act")}</text><text x="440" y="66">${lab("sec")}</text></g>
<g class="dimtxt"><path d="M120 392h220 M120 386v12 M340 386v12"/><text x="230" y="412">MCP · 2025-06-18 / 2025-11-25</text></g></svg>`;
}

function featured(items, l, I, V) {
  const [a, ...rest] = items;
  const tile = (s, k, cls) => `<article class="card ft ${cls}" data-id="${esc(s.id)}"><div class="ft-art">${partArt(s.cat, s.id, cls === "ft-l" ? "l" : "m")}</div><div class="ft-txt"><p class="no">${t(I, "partno", l)} <b>${partNo(s.rank - 1)}</b> · ${esc(catLabel(V, s.cat, l))}</p><h3 class="c-name"><a class="card-link" href="/${l}/s/${s.id}/" data-open="${esc(s.id)}">${esc(nameOf(s, l))}</a></h3><p class="c-by">${esc(authorOf(s, l))}</p>${cls === "ft-s" ? "" : `<p class="c-ol">${esc(s.ol[l] || s.ol.en)}</p>`}<div class="meters">${meter(t(I, "use", l), s.score.use)}${meter(t(I, "act", l), s.score.act)}${meter(t(I, "sec", l), s.score.sec)}</div></div><span class="ft-score"><b>${s.score.total}</b><small>${t(I, "total", l)}</small></span></article>`;
  return `<section class="wrap feat"><h2 class="h-sec"><span class="callout">01</span>${t(I, "feat", l)}</h2><p class="lede-s">${esc(t(I, "feat_sub", l))}</p><div class="bento">${tile(a, 0, "ft-l")}${rest.slice(0, 2).map(s => tile(s, 1, "ft-m")).join("")}${rest.slice(2, 4).map(s => tile(s, 2, "ft-s")).join("")}</div></section>`;
}
function newRail(items, l, I, V) {
  if (!items.length) return "";
  return `<section class="newband"><div class="wrap"><h2 class="h-sec inv"><span class="callout">02</span>${t(I, "fresh", l)}</h2><p class="lede-s inv">${esc(t(I, "fresh_sub", l))}</p><div class="rail">${items.map(s => `<article class="card nr" data-id="${esc(s.id)}">${partArt(s.cat, s.id)}<p class="no">${time(s.first_seen, l)}</p><h3 class="c-name"><a class="card-link" href="/${l}/s/${s.id}/" data-open="${esc(s.id)}">${esc(nameOf(s, l))}</a></h3><p class="c-ol">${esc(s.ol[l] || s.ol.en)}</p></article>`).join("")}</div></div></section>`;
}
function catBento(man, l, I, V) {
  const cc = man.cats || {};
  const cats = V.cats.filter(c => cc[c.id]).sort((a, b) => cc[b.id] - cc[a.id]);
  if (!cats.length) return "";
  return `<section class="wrap cats"><h2 class="h-sec"><span class="callout">03</span>${t(I, "bycat", l)}</h2><div class="cbento">${cats.map((c, i) => `<a class="ctile${i < 2 ? " big" : i < 6 ? " mid" : ""}" href="/${l}/?cat=${c.id}#catalogue" data-filter>${partArt(c.id, "cat", i < 2 ? "l" : "m")}<span class="ct-n">${String(i + 1).padStart(2, "0")}</span><b>${esc(c.label[l])}</b><small>${esc(t(I, "results", l, { n: cc[c.id] }))}</small></a>`).join("")}</div></section>`;
}
