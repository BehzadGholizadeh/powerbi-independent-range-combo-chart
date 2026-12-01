# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/). Versions before 1.0.0 are pre-releases.

## [Unreleased]

### Added
- **Configurable Scale Grouping (`Scale grouping` card, `0.2.4.0`)**:
  - Three selectable modes: **Independent per series** (default), **Shared by type** (one shared scale for all
    Column series, one independent shared scale for all Line series), and **Unified scale** (one shared domain &
    pixel coordinate transform across all Column and Line series).
  - Dedicated Auto / Manual Min-Max settings per mode; switching modes disables per-series range slices without
    overwriting them and restores them when returning to Independent.
  - 8 integration tests in `tests/integration/scaleGrouping.test.ts` + browser-harness Scenarios 12a–12b.
- **Standard Power BI Sorting (`sorting.default`)**:
  - Enables Power BI's native **Sort axis** menu (category ascending/descending and sort by selected Column or
    Line measure, including date hierarchies and active Drill Down levels) while keeping all series, Data Labels,
    Tooltips, category identities, and both independent Legends synchronized.
- **Global & Bulk Axis Visibility Controls**:
  - **Global axis visibility** card (`axesVisibility.showAllAxes`, default on) with a direct `topLevelToggle` on the
    card header: hides all axes (X-axis, all Column Y-axes, all Line Y-axes, titles, labels, lines, ticks) with one
    click without resetting lower-level settings, disables child axis cards with an explanatory message while off, and
    leaves **Gridlines** independent.
  - Precedence: Global **Show all axes** → Group bulk (**Column axis (Y)** / **Line axis (secondary Y)** / **X-axis**) →
    Individual series **Show value axis**. Persists across hierarchy drill levels and dynamic Legend series.
  - 7 integration tests in `tests/integration/bulkAxisVisibility.test.ts` + browser-harness Scenarios 10a–10c.
- **Native Power BI Drill Down & Drill Up (`drilldown.roles: ["category"]`)**:
  - X-axis supports multi-level hierarchies (Date, Store, Product, etc.) with Power BI's native header drill
    controls (Drill Up, Drill Mode, Drill Down on a point, Go to Next Level, Expand All Down One Level) and
    context-menu drill actions.
  - Multi-column category handling in `dataTransform.ts` preserves parent context (`Parent · Child` labels and
    chained `withCategory` selection IDs) during **Expand All**, while keeping **Column legend**, **Line legend**,
    independent scales, manual ranges, Data Labels, and Dynamic Format Strings intact across drill levels.
  - 8 integration tests in `tests/integration/drilldown.test.ts` + browser-harness Scenario 9 (`Year · Quarter`).
- **Two independent Legend field roles and panels**: **Column legend** (`columnLegend`) and **Line legend**
  (`lineLegend`) with separate disconnected selector table support, four mutually exclusive `dataViewMappings`,
  independent **All** / **None** controls, independent checkbox visibility state, and independent Format Pane
  show/hide toggles.
- **Complete Number Formatting, Data Labels & Dynamic Format Strings**:
  - Separate **Column data labels** (`outsideEnd`, `insideEnd`, `insideCenter`, `insideBase`, `auto`) and
    **Line data labels** (`above`, `below`, `center`, `auto`) cards with bold, background pill, font size, colour,
    format mode (`inherit`, `auto`, `custom`), display units (`Auto`, `None`, `K`, `M`, `B`, `T`, `Custom`), and
    decimal places (`0–6`).
  - 2D bounding-box collision detection for dense Data Labels.
  - Axis number formatting (**Column axis (Y)** & **Line axis (secondary Y)** *Numbers* group) and **Tooltips** card.
  - **Power BI Dynamic Format Strings** (`DataViewValueColumn.objects[i].general.formatString`) preserved per point
    and per dynamic Legend item across Data Labels, Axes, and Tooltips.
  - Deterministic formatting precedence: element custom > series custom > dynamic point format > measure format > auto.
- **Legend (dynamic series)** field well (#11). Every measure is evaluated once per legend item; a measure whose
  values differ between items becomes one series per item (Column or Line, from its well). Each generated series
  has its own scale and the full set of per-series settings, stored on the legend item's identity (stable when items
  are re-ordered, added or removed). Regular measures next to a dynamic measure are drawn once. (Measure, item) pairs
  without any value are skipped, so one SWITCH measure can feed only some indicators.
- Multi-select checkbox legend: a click toggles one series without affecting the others (no Ctrl needed);
  **All** / **None** buttons (Legend → *Show All / None buttons*); keyboard Space/Enter. Local visibility only.
- `docs/dynamic-legend.md` with DAX examples and the slicer-vs-legend distinction.
- 31 tests for dynamic series and the multi-select legend; browser-harness scenario 7.
- Standard-style axis controls, independent of the internal per-series scales (#6):
  - **Column axis (Y)** and **Line axis (secondary Y)** cards: on/off, labels on/off, text size, series or custom
    colours, label density, title on/off and size, axis line on/off and colour, tick marks on/off.
  - **X-axis** card: labels on/off, rotation (auto/0°/45°/90°), label interval, title on/off, text, size and colour,
    axis line on/off and colour, tick marks.
  - **Gridlines** card: on/off, reference scale (column or line), colour, thickness, solid/dashed/dotted.
  - Per-series **Axis title** text.
- 27 tests for axis visibility and formatting, including a check that hiding axes leaves series geometry unchanged.

### Fixed
- **External Filtering / Cross-Highlighting**: Line series (`path.msc-line-hl`, `circle.msc-marker-hl`) and Data
  Labels now render highlighted/filtered values when an external visual (such as a Store Table) cross-highlights
  or cross-filters the chart, while preserving all available months.
- The data mapping groups values by the optional Legend role. Without a Legend field the data view is ungrouped and
  behaves as before.
- Legend items are checkboxes (`role="checkbox"`, `aria-checked`) instead of toggle buttons; hidden items show an
  empty checkbox instead of strike-through text.
- Version 0.2.0 (pre-release, not validated in Power BI Desktop).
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
