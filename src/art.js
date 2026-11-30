// Procedural isometric "exploded part" illustrations (solid shaded faces, safety-orange accents).
const C = Math.cos(Math.PI / 6), S = 0.5;
const P = (x, y, z, s, ox, oy) => [ox + (x - y) * C * s, oy + (x + y) * S * s - z * s];
const pts = a => a.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
function box(x, y, z, w, d, h, cls, s, ox, oy) {
  const p = (a, b, c) => P(a, b, c, s, ox, oy);
  const top = [p(x, y, z + h), p(x + w, y, z + h), p(x + w, y + d, z + h), p(x, y + d, z + h)];
  const left = [p(x, y + d, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x, y + d, z + h)];
  const right = [p(x + w, y, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x + w, y, z + h)];
  const c = P(x + w / 2, y + d / 2, z + h, s, ox, oy);
  const bolt = w > 3 && d > 3 ? `<ellipse class="bolt" cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" rx="${(s * 0.55).toFixed(1)}" ry="${(s * 0.32).toFixed(1)}"/>` : "";
  return `<polygon class="${cls}-l" points="${pts(left)}"/><polygon class="${cls}-r" points="${pts(right)}"/><polygon class="${cls}-t" points="${pts(top)}"/>${bolt}`;
}
function cyl(x, y, z, r, h, cls, s, ox, oy) {
  const c0 = P(x, y, z, s, ox, oy), c1 = P(x, y, z + h, s, ox, oy);
  const rx = r * s * C * 1.05, ry = r * s * S * 1.05;
  return `<path class="${cls}-l" d="M${(c0[0] - rx).toFixed(1)} ${c0[1].toFixed(1)}A${rx.toFixed(1)} ${ry.toFixed(1)} 0 0 0 ${(c0[0] + rx).toFixed(1)} ${c0[1].toFixed(1)}V${c1[1].toFixed(1)}H${(c1[0] - rx).toFixed(1)}Z"/><ellipse class="${cls}-t" cx="${c1[0].toFixed(1)}" cy="${c1[1].toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}"/>`;
}
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
// recipes: list of [kind, x,y,z,w,d,h, cls]; units ~ 0..10
const R = {
  dev: [["b", 0, 0, 0, 10, 10, 1.2, "g"], ["b", 1.5, 1.5, 1.2, 7, 7, 3, "m"], ["b", 3, 3, 5.4, 4, 4, 1.2, "o"], ["b", 2, 6, 4.2, 2, 2, 1, "d"]],
  data: [["c", 5, 5, 0, 4, 2.2, "m"], ["c", 5, 5, 3.0, 4, 2.2, "m"], ["c", 5, 5, 6.0, 4, 2.2, "o"]],
  web: [["b", 0, 0, 0, 10, 10, 1, "g"], ["c", 5, 5, 1, 3.8, 5, "m"], ["c", 5, 5, 6.8, 1.6, 2.4, "o"]],
  browser: [["b", 0, 0, 0, 10, 8, 1, "g"], ["b", 0.6, 0.6, 1, 8.8, 6.8, 5.4, "m"], ["b", 0.6, 0.6, 6.4, 8.8, 1.6, 0.8, "o"]],
  cloud: [["b", 0, 0, 0, 10, 10, 1, "g"], ["b", 1, 1, 1, 3.6, 8, 6, "m"], ["b", 5.4, 1, 1, 3.6, 8, 4, "m"], ["b", 1, 1, 7.2, 3.6, 8, 0.8, "o"]],
  productivity: [["b", 1, 0, 0, 8, 10, 0.8, "m"], ["b", 1.4, 0.4, 1.4, 8, 10, 0.8, "m"], ["b", 1.8, 0.8, 2.8, 8, 10, 0.8, "o"]],
  comms: [["b", 0, 0, 0, 10, 10, 1, "g"], ["b", 1, 2, 1, 8, 6, 4, "m"], ["b", 3.5, 3.5, 5.4, 3, 3, 2.2, "o"]],
  finance: [["c", 3, 4, 0, 2.6, 1.6, "m"], ["c", 3, 4, 1.8, 2.6, 1.6, "m"], ["c", 7, 6, 0, 2.6, 1.6, "m"], ["c", 7, 6, 1.8, 2.6, 1.6, "m"], ["c", 7, 6, 3.6, 2.6, 1.6, "o"]],
  ai: [["b", 0, 0, 0, 10, 10, 1, "g"], ["b", 2, 2, 1, 6, 6, 2.4, "m"], ["b", 3.5, 3.5, 3.4, 3, 3, 3.4, "o"]],
  memory: [["b", 1, 1, 0, 8, 8, 1.4, "m"], ["b", 1, 1, 2.4, 8, 8, 1.4, "m"], ["b", 1, 1, 4.8, 8, 8, 1.4, "o"]],
  media: [["b", 0, 0, 0, 10, 10, 1, "g"], ["b", 1, 3, 1, 8, 1.4, 6, "m"], ["c", 6, 1.5, 1, 1.4, 4.6, "o"]],
  security: [["b", 0, 0, 0, 10, 10, 1, "g"], ["b", 2.5, 2.5, 1, 5, 5, 4, "m"], ["c", 5, 5, 5, 1.8, 2.8, "o"]],
  analytics: [["b", 0, 0, 0, 10, 10, 1, "g"], ["b", 1, 6, 1, 2, 2, 2, "m"], ["b", 4, 6, 1, 2, 2, 4, "m"], ["b", 7, 6, 1, 2, 2, 7, "o"]],
  maps: [["b", 0, 0, 0, 10, 10, 0.8, "m"], ["c", 6, 4, 0.8, 1.2, 4.5, "o"], ["b", 1, 6.5, 0.8, 3, 3, 1.5, "g"]],
  science: [["b", 0, 0, 0, 10, 10, 1, "g"], ["c", 3.5, 5, 1, 2, 5, "m"], ["c", 7, 5, 1, 1.4, 3, "o"]],
  files: [["b", 0.5, 0, 0, 9, 10, 1.2, "m"], ["b", 0.5, 0, 1.2, 4, 10, 0.6, "o"], ["b", 1.5, 1, 1.8, 7, 8, 3, "g"]],
  other: [["b", 0, 0, 0, 10, 10, 1, "g"], ["c", 5, 5, 1, 3, 3, "m"], ["c", 5, 5, 4, 1.2, 3, "o"]],
};
export function partArt(cat, seed = "", size = "m") {
  const rec = R[cat] || R.other, h = hash(seed + cat);
  const s = size === "l" ? 15 : 10.5, ox = size === "l" ? 150 : 104, oy = size === "l" ? 150 : 104;
  const dx = (h % 3) - 1, ex = 1 + ((h >> 3) % 3) * 0.9; // per-server variation: offset + explode gap
  let out = "", lift = 0;
  rec.forEach((r, i) => {
    const [k, x, y, z, a, b, c, cls] = r;
    const zz = z + (i ? lift : 0);
    out += k === "b" ? box(x + (i === rec.length - 1 ? dx * 0.5 : 0), y, zz, a, b, c, cls, s, ox, oy) : cyl(x, y, zz, a, b, c, s, ox, oy);
    lift += i ? 0 : ex * 0.6;
  });
  const top = P(5, 5, 12 + ex, s, ox, oy);
  const W = size === "l" ? 300 : 208, Hh = size === "l" ? 260 : 180;
  return `<svg class="art art-${size}" viewBox="0 0 ${W} ${Hh}" aria-hidden="true" focusable="false"><ellipse class="shadow" cx="${ox}" cy="${oy + 5 * s + 4}" rx="${7.6 * s}" ry="${3.2 * s}"/><g class="parts">${out}</g><path class="lead" d="M${top[0].toFixed(0)} ${(top[1] + 8).toFixed(0)}V${(top[1] - 6).toFixed(0)}h${size === "l" ? 60 : 40}"/></svg>`;
}
export function heroArt(labels) {
  const s = 20, ox = 260, oy = 150;
  const L = [
    box(0, 0, 0, 12, 12, 1.4, "g", s, ox, oy) + box(1, 1, 1.4, 10, 10, 0.6, "m", s, ox, oy),
    box(2, 2, 4, 8, 8, 2.2, "m", s, ox, oy) + box(3.2, 3.2, 6.2, 2, 2, 0.8, "d", s, ox, oy) + box(6.6, 3.2, 6.2, 2, 2, 0.8, "d", s, ox, oy),
    box(3, 3, 9.6, 6, 6, 1.6, "o", s, ox, oy) + cyl(6, 6, 11.2, 1.3, 1.2, "m", s, ox, oy),
    cyl(6, 6, 14.6, 2.2, 0.8, "o", s, ox, oy) + cyl(6, 6, 15.4, 0.9, 2.4, "m", s, ox, oy),
  ];
  const c = [P(12, 6, 1, s, ox, oy), P(10, 2, 5.5, s, ox, oy), P(3, 9, 10.5, s, ox, oy), P(6, 6, 18, s, ox, oy)];
  const tgt = [[470, 330], [480, 190], [70, 210], [120, 70]];
  const co = c.map((p, i) => `<g class="co"><path d="M${p[0].toFixed(0)} ${p[1].toFixed(0)}L${tgt[i][0]} ${tgt[i][1]}"/><circle cx="${tgt[i][0]}" cy="${tgt[i][1]}" r="17"/><text class="n" text-anchor="middle" x="${tgt[i][0]}" y="${tgt[i][1] + 5}">${String(i + 1).padStart(2, "0")}</text><text class="lb" x="${tgt[i][0] + (tgt[i][0] > 260 ? -24 : 24)}" y="${tgt[i][1] + 5}" text-anchor="${tgt[i][0] > 260 ? "end" : "start"}">${labels[i] || ""}</text></g>`).join("");
  const sh = P(6, 6, 0, s, ox, oy);
  return `<svg class="hero-art" viewBox="0 0 540 470" aria-hidden="true" focusable="false"><ellipse cx="${sh[0]}" cy="${sh[1] + 40}" rx="230" ry="70" fill="#000" opacity=".35" filter="blur(8px)"/>${L.map(x => `<g class="layer">${x}</g>`).join("")}${co}<g class="dm"><path d="M40 440H500M40 432v16M500 432v16"/></g><text class="dimt" x="270" y="462" text-anchor="middle">MCP · STDIO / STREAMABLE-HTTP / SSE</text></svg>`;
}
