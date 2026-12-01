# Independent Range Combo Chart for Power BI

A Power BI custom visual featuring multi-series line and clustered column charts with independently configurable
scales and display ranges.

> **Status: v0.2.4 — pre-release development** (two independent dynamic Legends, complete number formatting, native Drill Down, global/bulk axis visibility, sorting, cross-highlighting, and configurable Scale Grouping on branch `feature/dynamic-multiselect-legend`). The visual builds, packages and passes its 224-test automated suite.
> It has **not yet been validated in Power BI Desktop or the Power BI service.** See [Project status](docs/project-status.md).

---

## The problem

The standard *Line and clustered column chart* in Power BI gives all column series one value axis and all line series
one secondary axis. When metrics of very different magnitudes are combined — for example

| Metric | Typical magnitude |
|---|---|
| Sales Amount | hundreds of millions |
| Sales Quantity | tens of thousands |
| Profit Margin | 0–100 |
| Average Basket Value | around one million |
| Customer Count | around one thousand |

the smaller series are compressed into a flat line or near-invisible columns, and there is no way to give an
individual series its own display range.

## The approach

Every series — each measure in **Column values** and each measure in **Line values** — is positioned with **its own
scale**. The display range of each scale is configured per series:

* **Auto** — computed from that series' data, with optional padding, zero inclusion and rounding to nice values.
* **Manual** — a fixed minimum and/or maximum entered by the report author. Manual values are used exactly as entered.

Changing the range of one series never moves another series. Series can optionally be placed in a shared
*scale group* when they should be compared on the same scale (for example Actual vs Target).

## Features

Status legend: ✅ implemented and covered by automated tests · 🔲 planned.
"Automated tests" means Vitest unit/integration tests with a fake Power BI host — not Power BI Desktop.

| Area | Feature | Status |
|---|---|---|
| Data | X-axis category (with native **Drill Down / Drill Up / Expand All** hierarchy support), multiple measures in *Column values*, multiple measures in *Line values*, independent *Column legend* & *Line legend* roles, extra *Tooltips* measures | ✅ (Desktop validation pending) |
| Formatting | Separate *Column data labels* & *Line data labels* (positions, bold, background, collision detection), *Dynamic Format Strings*, Display Units, Decimal Precision, *Tooltips* card, Axis number formatting | ✅ |
| Data | **Two independent Legends (`Column legend` & `Line legend`)**: separate `SWITCH` measures + independent selector tables → independent Column and Line series with two separate multi-select Legend panels — [guide](docs/dynamic-legend.md) | ✅ (Desktop validation pending) |
| Data | Null / blank / missing values (no bar, line gap or optional connect) | ✅ |
| Data | Negative and zero values | ✅ |
| Scales | Independent scale per series | ✅ |
| Scales | Range modes: Auto, Manual (min & max), Manual min + auto max, Auto min + manual max | ✅ |
| Scales | Auto options: include zero, padding %, round to nice values | ✅ |
| Scales | Invalid manual range (min ≥ max) → automatic range + visible warning (values are not altered) | ✅ |
| Scales | Out-of-range values: clip with ▲/▼ indicator, or hide | ✅ |
| Scales | Optional shared scale groups | ✅ |
| Columns | Clustered columns; colour, transparency, data labels, display units, decimals | ✅ |
| Lines | Colour, transparency, width, solid/dashed/dotted, markers, marker size, data labels | ✅ |
| Axes | Per-series value axis (on/off, left/right), stacked outward; outer axes dropped with a warning when space is short | ✅ |
| Axes | Standard-style axis controls independent of the series scales: Column-axis and Line-axis cards (show, labels, colours, density, titles, axis line, ticks), X-axis (labels, rotation, interval, title, line, ticks), Gridlines (reference scale, colour, thickness, style), per-series axis titles; all axes can be hidden | ✅ |
| Format pane | Per-series settings through a **Series** drop-down (one card for any number of series) | ✅ |
| Interaction | Shared per-category tooltip with real (unscaled) values and out-of-range notes | ✅ |
| Interaction | Category selection, Ctrl/Shift multi-select, cross-filtering, context menu, bookmarks sync | ✅ |
| Interaction | Cross-highlighting from other visuals | ✅ |
| Interaction | Multi-select checkbox legend: click toggles one series (no Ctrl), **All** / **None** buttons; local visibility only, never filters other visuals | ✅ |
| Interaction | Keyboard navigation (arrows, Enter, Esc), legend items focusable | ✅ |
| Platform | Report theme colours, high-contrast mode, interactions disabled on dashboard tiles | ✅ |
| Platform | Localization of visual text | 🔲 |
| Validation | Power BI Desktop validation | 🔲 |

## Configuration at a glance

Format pane cards:

| Card | Contents |
|---|---|
| **Series** | per series: show, colour, transparency, line width/style, markers, blank handling, data labels, display units, decimals |
| **Series ranges & axes** | per series: range mode, minimum, maximum, include zero, padding, nice rounding, out-of-range behaviour, scale group, show value axis, axis position |
| **Global axis visibility**, **X-axis**, **Column axis (Y)**, **Line axis (secondary Y)**, **Gridlines** | master *Show all axes* override, bulk Column/Line axis visibility, X-axis, and independent gridlines |
| **Legend**, **Column data labels**, **Line data labels**, **Tooltips**, **Range warnings** | two independent legend controls, separate data label cards, tooltip & warning settings |

Details: [User guide](docs/user-guide.md).

## Architecture overview

```
DataView ─► data/dataTransform ─► ChartModel (series + settings)
                                     │
                                     ▼
                     scales/rangeEngine  (pure, one call per series)
                     scales/scaleResolver (scale groups, axis plan)
                                     │
                                     ▼
          rendering/layout ─► rendering/geometry (pure) ─► rendering/renderer (D3 SVG)
                                     │
   formatting/formattingModel ◄──────┘   interactions/tooltip, selection via host services
```

Each series' internal scale (used for drawing) is separate from the visible axis (an optional view of that scale),
so axes can be hidden without affecting how series are drawn. Full write-up: [docs/architecture.md](docs/architecture.md).

## Installation (Power BI Desktop)

1. Download the `.pbiviz` file from the latest GitHub Release (or build it, see below).
2. Power BI Desktop → **Visualizations** pane → **… (Get more visuals)** → **Import a visual from a file**.
3. Select the `.pbiviz` file and confirm the import prompt.

## Development

Requirements: Node.js 18 or later (developed with Node 24, CI uses Node 22).

```powershell
npm install
```

```powershell
npm run build
```

| Command | Purpose |
|---|---|
| `npm run build` | type-check, run tests, then `pbiviz package` → `dist/*.pbiviz` |
| `npm test` | Vitest unit + integration tests (jsdom) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint with the official Power BI visuals rules |
| `npm run harness` | builds and serves a browser harness that renders the real visual with synthetic data at http://127.0.0.1:5178 |
| `npm start` | `pbiviz start` for the Power BI service developer visual (requires a dev certificate) |

See [docs/development-guide.md](docs/development-guide.md) for project layout, conventions and the release process.

## Testing

```powershell
npm test
```

224 automated tests cover the range engine (independently of rendering), scale resolution, data mapping, geometry,
layout, global/bulk/per-series axis visibility and formatting, hierarchical drill-down/expand-all, two independent dynamic legends, number formatting/data labels/dynamic format strings, tooltips, the Format pane model and the full visual rendered in jsdom with a fake
host (selection, highlighting, legend toggling, keyboard, resizing, hidden axes). Latest results: [docs/test-report.md](docs/test-report.md).

`examples/sample-data.csv` contains synthetic data for manual testing in Power BI Desktop.

## Known limitations

Summary — full list in [docs/known-limitations.md](docs/known-limitations.md):

* When both **Column legend** and **Line legend** are active simultaneously, `Column legend × Category` is capped at 5,000 rows and `Line legend` at 60 items; see [dynamic-legend.md](docs/dynamic-legend.md#known-limitations).
* Legend-click visibility is per session; use the *Show* setting to hide a series permanently.
* Categorical X-axis only (no continuous time axis), up to 5,000 categories.
* Zero lines of different series are not aligned automatically.
* English-only visual text.

## Screenshots

Browser-harness preview using synthetic data (showing two independent Legend panels, independent Y-axes, Column & Line Data Labels, Dynamic Format Strings, and a formatted hover tooltip). Power BI Desktop screenshots will be added after Phase 6 Desktop validation.

![Independent Range Combo Chart preview](docs/images/combo-chart-preview.png)

## Roadmap

Tracked as GitHub milestones and issues:

| Phase | Scope | Status |
|---|---|---|
| 0 | Repository and architecture | done |
| 1 | Data mapping and foundational rendering | implemented, automated tests pass, Desktop validation pending |
| 2 | Multiple Column and Line series | implemented, automated tests pass, Desktop validation pending |
| 3 | Independent range engine | implemented, automated tests pass, Desktop validation pending |
| 4 | Formatting and configuration UI (incl. standard axis controls) | implemented, automated tests pass, Desktop validation pending |
| 5 | Interactions and tooltips | implemented, automated tests pass, Desktop validation pending |
| 4b | Dynamic multi-select Legend (#11) | implemented on `feature/dynamic-multiselect-legend`, automated tests pass, Desktop validation pending |
| 6 | Testing and validation | automated suite in place; Desktop validation not started |
| 7 | Packaging and release | packaging works; no release yet |

## License

[MIT](LICENSE). Third-party dependencies are listed in `package.json` and keep their own licenses.
