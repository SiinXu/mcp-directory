# Design notes — MCP Parts Catalogue (2026-11-30 revision)

Concept: an **industrial parts catalogue / technical drawing sheet**. Every MCP server is a numbered
"part" (PART NO. 0001…), drawn as a procedural isometric component, with a spec block and a 3-axis
inspection meter (Purpose · Maintenance · Security).

## Why this revision
The previous look (graphite hero, safety-orange accent, condensed uppercase Big Shoulders headline)
collided with the sister site agent-incidents (black ground, red-orange, condensed white headline).
This revision moves every identity lever away from it:

| Lever | agent-incidents | mcp (now) |
|---|---|---|
| Ground | black | light-grey catalogue paper `#E5E5E1`, light drawing-sheet hero `#F3F3EF` |
| Accent | red-orange | industrial yellow `#F2B705` (always with near-black ink), olive secondary `#4F5A2E` |
| Headline | condensed heavy grotesk, uppercase | **Unbounded** 700/500 — wide, rounded geometric, sentence case, tight tracking |
| Hero | dark block | drafting grid (24px / 120px), hazard-stripe top edge, title block (DWG / SCALE / SHEET / REV), yellow highlighter marks on the headline |

## Palette (light)
- bg `#E5E5E1`, panel `#F7F7F4`, panel2 `#EDEDE8`, ink `#1A1C1B`, ink2 `#3E423F`, mute `#5D615E`
- accent fill `#F2B705` (text on it is `#1A1C1B`); accent text `#6B5200` (AA on panels)
- olive `#4F5A2E` / olive-soft `#DFE3CC` (new-servers band, "new" flags)
- No blue or purple anywhere.

Dark mode: charcoal-olive (`#1B1D1A` / `#262925`) with yellow `#F5C21B`; the hero stays a drawing
sheet (grid + hazard stripe), not a flat black block.

## Type
- Display: Unbounded 500/700 (self-hosted woff2, latin + latin-ext + vietnamese subsets, `unicode-range`).
- Body: IBM Plex Sans 400/600; data/labels: IBM Plex Mono 400/600 (self-hosted).
- CJK pages (zh-cn, zh-tw, ja, ko) fall back to system CJK fonts for headings; no CJK webfont is
  shipped to any page.

## Illustration
`src/art.js` draws isometric boxes/cylinders with face classes `g/m/o/d` × `-t/-l/-r` coloured by CSS
variables. Accent faces are yellow (`#FFD54A / #A87D00 / #D9A300`). Each category has its own recipe;
per-server seed varies the parts. The hero is an exploded 4-layer stack with numbered callouts
(01 Registry, 02 Maintenance, 03 Purpose, 04 Security) and a dimension line.
On the yellow featured tile the accent faces flip to charcoal.

## Layout / hierarchy
- Hero (drawing sheet) → stats chips (first chip yellow)
- 01 Featured bento: one large yellow tile + 3 panels
- 02 "Fresh off the line": olive band with hazard edge, horizontal snap rail
- 03 "Browse by assembly": category bento, the largest tile in charcoal
- Sticky filter tools → paginated card grid (24/page; every 9n+1 card is wide)
- Footer: graphite with hazard-stripe top edge
- No thin-line boxed structure: surfaces separate by tone + soft shadow; radius 18–28px.
- Texture: SVG noise overlay + drafting grid. Micro-animation: floating hero layers, card lift,
  meter fill, reveal below the fold (respects `prefers-reduced-motion`).

## Interaction (unchanged rules)
Whole card is a stretched link; centred modal ≤760px × ≤85vh (mobile too: 12px gutter, rounded, not full-screen), URL `?s=`, Esc/Back/backdrop close,
focus trap; 10 locales; Han-safety on non-Chinese pages; no overflow at 390px.
