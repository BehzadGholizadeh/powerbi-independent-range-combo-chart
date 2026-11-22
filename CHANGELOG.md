# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/). Versions before 1.0.0 are pre-releases.

## [Unreleased]

### Added
- Standard-style axis controls, independent of the internal per-series scales (#6):
  - **Column axis (Y)** and **Line axis (secondary Y)** cards: on/off, labels on/off, text size, series or custom
    colours, label density, title on/off and size, axis line on/off and colour, tick marks on/off.
  - **X-axis** card: labels on/off, rotation (auto/0°/45°/90°), label interval, title on/off, text, size and colour,
    axis line on/off and colour, tick marks.
  - **Gridlines** card: on/off, reference scale (column or line), colour, thickness, solid/dashed/dotted.
  - Per-series **Axis title** text.
- 27 tests for axis visibility and formatting, including a check that hiding axes leaves series geometry unchanged.

### Changed
- Gridlines now follow an internal series scale instead of the first visible axis, so they work with all axes hidden.
- Layout reserves space only for visible axis elements (labels, ticks, titles).

### Removed
- The `valueAxes` format object (replaced by `columnAxis`, `lineAxis`, `gridlines`). Pre-release change: value-axis
  settings saved with v0.1.0 are not migrated.

## [0.1.0] - 2026-11-22

First functional version. Not released; not yet validated in Power BI Desktop.

### Added
- Data roles: X-axis category, multiple *Column values*, multiple *Line values*, *Tooltips*.
- Independent scale per series with range modes Auto, Manual (min & max), Manual minimum, Manual maximum.
- Auto range options: include zero, padding %, round to nice values.
- Visible warning (no value rewriting) for invalid manual ranges.
- Out-of-range handling: clip with ▲/▼ indicator, or hide.
- Optional scale groups for series that should share a scale.
- Clustered columns and lines with per-series colour, transparency, line width/style, markers, data labels,
  display units and decimals; blank handling (gap or connect).
- Per-series value axes (left/right) stacked outward; outer axes dropped with a warning when space is short.
- Format pane with per-series **Series** drop-down containers.
- Shared per-category tooltips with real values, cross-filtering selection, multi-select, context menu, bookmark
  sync, cross-highlighting, session-level legend toggling, keyboard navigation, theme and high-contrast colours,
  interactions disabled on dashboard tiles.
- 110 automated tests (Vitest + jsdom), browser harness, synthetic sample data, CI workflow.
