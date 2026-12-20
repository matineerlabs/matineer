# Matineer Chrome Web Store Assets

HTML/CSS templates rendered to exact PNG dimensions via headless Chrome (`render.ps1`). Using HTML/CSS keeps the store assets aligned with the app's real **Theater Slate** palette and local **Outfit** + **Geist** fonts, while letting you swap screenshots or tweak copy without rebuilding from scratch in a design tool.

## Structure

- `sources/` — Raw screenshots captured from the production build (`npm --prefix extension run build`, so `DebugStatesPane` is stripped).
  - `schedules-overview.png` — Schedules tab (used by `card-1`, `card-4`, `marquee`)
  - `available-movies.jpg` — Available Movies tab (used by `card-2`)
  - `schedule-card.png` — Single schedule card with trailer overlap (used by `card-3`)
  - `theater-picker.png` — Choose Theater modal (used by `card-5`)
- `theme.css` — Shared Theater Slate colors, local `.woff2` font imports (from `extension/.output/chrome-mv3/assets/`), ambient glows, gold top accent bar, and `.shot-frame` styling.
- `card-1.html` – `card-5.html` — CWS screenshot cards (`1280×800`).
- `promo-tile.html` — CWS Small Promo Tile (`440×280`).
- `marquee.html` — CWS Marquee Promo Tile (`1400×560`).
- `render.ps1` — Renders any template to `out/<name>.png` using headless Chrome (falls back to Edge).
- `out/` — Final PNG outputs ready to upload to the Chrome Web Store.

## Design System

- **Palette** (mirrors `extension/tailwind.config.js`):
  - Canvas background: `#0b0f17` → `#090c12` (from `ts-dim` `#0a0e15` / `ts-bg` `#0f131a`)
  - Text: `#f4f6fb` / `#dfe2ec` (`ts-text`), subheads `#b4b9c6` / `#a8abb5` (`ts-muted`)
  - Gold accent: `#ffd165` (`ts-gold`)
  - Timeline colors: Regular `#1d63d0`, Premium `#861fdd`, Break `#c2640a`
- **Typography:**
  - Headlines: `Outfit` Bold (`700`), `-0.025em` tracking, sentence case
  - Body / subheads: `Geist` Regular/Medium (`400`/`500`)
  - Brand lockup (matches `Sidebar.tsx`): `Outfit` Semibold (`600`) uppercase `MATINEER` (`#dfe2ec`, `-0.025em` tracking) + `Geist` Medium (`500`) `Movie Marathon Planner` (`#a8abb5`)
- **Readability rules for CWS:**
  - Chrome Web Store displays `1280×800` screenshots at roughly half size (~`640×400`), so let UI crops fill ~93% of the width and bleed off the bottom edge instead of wrapping them in wide margins.
  - Keep headlines short (4–6 words) and subheads to one plain sentence.
  - Omit `AMC` from the small promo tile for trademark cleanliness.

## Regenerating Assets

> **Prerequisite:** Run `npm --prefix extension run build` at least once so `theme.css` can load the local `.woff2` fonts from `extension/.output/chrome-mv3/assets/`.

1. Replace the matching image in `sources/` (keep the same filename, or update the `<img src="./sources/...">` path in the HTML file).
2. Run `render.ps1` from PowerShell:

```powershell
# Store screenshot cards (1280x800)
powershell -ExecutionPolicy Bypass -File .\cws-assets\render.ps1 -Names card-1
powershell -ExecutionPolicy Bypass -File .\cws-assets\render.ps1 -Names card-2
powershell -ExecutionPolicy Bypass -File .\cws-assets\render.ps1 -Names card-3
powershell -ExecutionPolicy Bypass -File .\cws-assets\render.ps1 -Names card-4
powershell -ExecutionPolicy Bypass -File .\cws-assets\render.ps1 -Names card-5

# Small promo tile (440x280)
powershell -ExecutionPolicy Bypass -File .\cws-assets\render.ps1 -Names promo-tile -Width 440 -Height 280

# Marquee promo tile (1400x560)
powershell -ExecutionPolicy Bypass -File .\cws-assets\render.ps1 -Names marquee -Width 1400 -Height 560
```

3. Open the generated PNGs in `out/` to check crop alignment. If a new screenshot has a different aspect ratio or sidebar width, adjust `width`, `left`, `top`, and `height` on `.shot-frame img` in that card's HTML file and re-render.

## Card Reference

| File | Size | Source image | Layout notes |
| :--- | :--- | :--- | :--- |
| `card-1.html` | `1280×800` | `schedules-overview.png` | Full app width (`1184px`), bottom bleed |
| `card-2.html` | `1280×800` | `available-movies.jpg` | Sidebar, top nav, and scrollbar cropped out |
| `card-3.html` | `1280×800` | `schedule-card.png` | Full-width single card + color legend pills |
| `card-4.html` | `1280×800` | `schedules-overview.png` | Split layout with 3 floating 3D isometric sidebar crops |
| `card-5.html` | `1280×800` | `theater-picker.png` | Split layout with modal bleeding right & bottom |
| `promo-tile.html` | `440×280` | `matineer-logo.svg` | Horizontal lockup, clean dark slate background |
| `marquee.html` | `1400×560` | `schedules-overview.png` + logo | Split hero with tilted schedule preview |
