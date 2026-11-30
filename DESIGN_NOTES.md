# MCP Directory — DESIGN_NOTES (written 2026-11-29 ET, before CSS)

Brand: **Incidental AI**. Style follows Siin's two favourite references (both Read as screenshots on 2026-11-29):
- **Light = 画廊线描 / Gallery line-drawing** (skills.incidental.site/preview/5): beige paper with a faint hairline grid, big
  serif display headline, small grotesk UI, hand-drawn line illustrations with an offset tint shadow. The reference
  uses a light-blue offset shadow — **recoloured to warm ochre** (no blue/purple anywhere in the UI).
- **Dark = 黑白拼贴 / B/W collage** (skills.incidental.site/preview/6): near-black page, pure bone-white type,
  black-and-white masonry tiles (here: dithered line-art "plates" per category instead of photos), mono labels.

## Tokens
| Token | Light | Dark |
|---|---|---|
| --bg | #F1ECE2 paper | #0B0A09 |
| --sheet (cards) | #FBF8F2 | #151311 |
| --ink | #1E1B17 | #F1ECE2 |
| --ink-2 | #4A443C | #CFC7BA |
| --mute | #6B6257 | #9C9286 |
| --rule | #1E1B1724 | #F1ECE224 |
| --grid | #1E1B170D | — |
| --accent (one CTA, score ink) | #B8430F vermilion-rust | #F08A4B |
| --tint (illustration offset shadow) | #E7D3AE ochre | #2A2622 |
Score bars use a single warm family (ink / rust / ochre); never blue, purple, indigo, teal, neon, gradients or orbs.

## Type (self-hosted, Latin only; CJK pages fall back to system fonts, no CJK webfont)
Instrument Serif (display + italic swash), Geist (UI), Geist Mono (numbers, labels, install snippets).

## Components
- Masthead: issue-style date line ("Updated 2026-11-29 · 31,204 indexed") · huge serif headline · line illustrations (plug, socket, tools) floating at the edges.
- Toolbar: search (⌘K), category chips, language/transport selects, sort (score / stars / recent / new). All state in the URL (`?q=&cat=&lang=&sort=&s=<id>`).
- Cards: masonry-ish grid; whole card is a stretched link to the full page (/{loc}/s/{id}/), JS intercepts to open the centred modal (≤760px, ≤85vh, internal scroll; full-screen sheet ≤600px).
  Card shows: name, author, one-line usage, 3 score meters (Use / Activity / Security), stars, updated, category.
- Ranking view (/{loc}/ranking/): dense hairline table, sortable by each axis.
- Methodology (/{loc}/about/): exact formulas, signal list, data sources, limits.
- Motion: headline letters rise (clip mask), illustrations draw their strokes (stroke-dashoffset), card tilt-lift on hover; all off under prefers-reduced-motion.
