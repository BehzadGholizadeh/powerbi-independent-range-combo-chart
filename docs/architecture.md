# Architecture

Target platform: Power BI custom visual API **5.11.1**, built with **powerbi-visuals-tools 7.2.1** (`pbiviz`),
TypeScript 5.5, D3 sub-modules (`d3-selection`, `d3-scale`, `d3-shape`, `d3-array`) and
`powerbi-visuals-utils-formattingutils` for locale-aware number formatting.

## 1. Power BI custom visual SDK architecture

A custom visual is a TypeScript class implementing `IVisual`, bundled by `pbiviz` (Webpack) into a `.pbiviz`
package together with `capabilities.json` (data roles, data mapping, format objects) and `pbiviz.json` (metadata).

| SDK entry point | Used for |
|---|---|
| `constructor(options)` | DOM root, `IVisualHost` services (selection manager, tooltip service, colour palette, event service) |
| `update(options)` | receives the `DataView` and viewport on every data, format or size change |
| `getFormattingModel()` | builds the Format pane (Formatting Model API) |
| `ISelectionManager` | selection, cross-filtering, context menu, bookmark sync (`registerOnSelectCallback`) |
| `ITooltipService` | native Power BI tooltips |
| `host.hostCapabilities.allowInteractions` | disables interaction where the host forbids it (dashboard tiles) |

The visual renders into its own SVG; no iframe or external page is used.

### Verified SDK facts and how they shaped the design

| Question | Finding | Consequence |
|---|---|---|
| Multiple measures per field well? | A `Measure` role accepts many fields; with a categorical mapping (`values.select`) each arrives as its own `DataViewValueColumn` tagged with `source.roles`. | Wells: Category, Column values, Line values, Tooltips. One series per measure. |
| Per-series formatting that scales to N series? | `FormattingGroup.container` → `FormattingContainer.containerItems[]` renders a **Series** drop-down inside one card. Slices use `selector: { metadata: queryName }`, persisting values on the measure column. | One card regardless of series count; settings follow the measure when fields are reordered. |
| Independent value scales? | The SDK has no axis model; the visual draws everything itself. | One scale per series. Axes are an optional rendering of a scale. |
| Persisting legend clicks? | `persistProperties` is not reliable for report consumers in reading view. | Legend toggling is session-level; the persistent switch is the *Show* setting. |
| Highlighting | `supportsHighlight` delivers `highlights[]` next to `values[]`. | Highlighted portion drawn over a faded full column; unhighlighted markers dimmed. |
| `const enum`s in the typings | `FormattingComponent`, `ValidatorType` etc. are `const enum`s in a `declare module`; isolated-module transpilers (Vitest/esbuild) cannot inline them. | Control types are written as string literals the typings accept; validator kinds use their numeric values. |

## 2. Data mapping

```
dataRoles: category (Grouping, max 1) · columnValues (Measure, N) · lineValues (Measure, N)
           · legend (Grouping, max 1, optional) · tooltips (Measure, N)
dataViewMappings.categorical:
  categories: for category, dataReductionAlgorithm top 5000
  values: group by legend, select [columnValues, lineValues, tooltips], dataReductionAlgorithm top 60
```

Without a Legend field Power BI returns an ungrouped data view (`values.source` undefined), handled exactly as
before. With a Legend field every measure is evaluated per legend item (`values.grouped()`), and the visual never
evaluates DAX itself. The capabilities schema allows only one `group.by` role per data view, so Column values and
Line values share one Legend field. See [dynamic-legend.md](dynamic-legend.md#why-there-is-one-legend-field).

**Dynamic series rules** (`transform`, `src/data/dataTransform.ts`):

* A measure is *split* when it has ≥ 2 legend items and their values differ, or when there is exactly 1 item.
  Otherwise (identical for every item) it is a regular series.
* A split (measure, item) pair with no values (and no highlights) is skipped.
* Key `kind|queryName|m:<item value>`: stable under re-ordering. Name = formatted item value, plus
  `· <measure>` when two series would otherwise share a name.
* Settings are read from `group.objects` and written through the selector of
  `createSelectionIdBuilder().withSeries(values, group)`. `settingsKey` dedupes Format-pane entries that share one
  object.
* Default colour = `colorPalette.getColor(<item label>)`.

`src/data/dataTransform.ts` converts the `DataView` into a `ChartModel`:

* category labels (formatted with the column's format string and the host locale) and one `ISelectionId` per category;
* one `SeriesModel` per (measure, role), or per (measure, role, legend item) for dynamic series. Key
  `column|<queryName>` / `line|<queryName>[|m:<item>]`, plus `selector` and `settingsKey` for the Format pane;
* values normalised to `number | null` (null, undefined, empty string, NaN, non-numeric → `null`);
* highlights, format string and parsed per-series settings.

The transform is pure; selection IDs, default colours and category formatting are injected, which makes it testable
without a host.

## 3. Series management

* Series kind comes from the well (`columnValues` → column, `lineValues` → line). Columns are drawn before lines.
* Visibility has two layers: **Show** (persisted per measure, removes the series from the legend) and the
  **legend toggle** (session-level, keeps the series in the legend struck through).
* Hidden series are removed *before* scale resolution and layout, so remaining columns re-cluster and no axis is
  reserved for a hidden series.
* A measure placed in both wells becomes two series with distinct keys but shares one metadata object (and therefore
  one set of settings) — a platform constraint, documented in the limitations.

## 4. Range calculation

`src/scales/rangeEngine.ts` — pure, no DOM, called once per series:

```
computeRange(values, { mode, manualMin, manualMax, includeZero, paddingPercent, nice }) →
  { min, max, dataMin, dataMax, manualMinApplied, manualMaxApplied, belowCount, aboveCount, warnings[] }
```

Rules, in order:

1. Data extent of finite values (none → neutral `[0, 1]`).
2. *Include zero* extends the automatic sides to contain 0.
3. Manual bounds replace their side. **Manual values are never padded, rounded or rewritten.**
   `min ≥ max` → both manual bounds are ignored for drawing and a warning is returned.
   An empty manual bound behaves as automatic.
4. Degenerate ranges are opened only on the automatic side (single value → ±10 %, all zeros → `[0, 1]`,
   data entirely beyond a one-sided manual bound → a span derived from the data, plus a warning).
5. Padding (% of span) on automatic sides; never pads a zero bound created by *Include zero*, never crosses zero for
   all-positive or all-negative data.
6. Nice rounding (`d3.scaleLinear().nice()`) applied to automatic sides only.
7. Counts of values below/above the final range.

`src/scales/scaleResolver.ts` applies optional **scale groups** (series with the same non-zero group share the union
of their individual ranges) and produces the **axis plan** (which visible series show an axis, on which side).

## 5. Independent scales and the axis separation

Three concepts are kept separate:

| Concept | Where | Notes |
|---|---|---|
| **Internal scale** | `ResolvedScale.domain` → `seriesScale(domain, plotHeight)` in `rendering/geometry.ts` | Always exists for every visible series. All positions, clipping, indicators, labels and hit-testing use it. |
| **Visible axis** | `AxisSpec` from `planAxes()` + `AxisLayout` from `computeLayout()` | Optional. Hiding it changes only the space reserved and the DOM drawn, never a series' scale. |
| **Axis formatting** | `columnAxis`, `lineAxis`, `categoryAxis`, `gridlines` objects + per-series *Show value axis*, *Axis position*, *Axis title* | Applied by layout (space reserved only for visible labels/ticks/titles) and renderer. |

Consequently any combination of hidden axes is valid: series stay correctly positioned on their own scales.
Gridlines are computed from an internal scale chosen by `scaleResolver.gridReference()` (first visible column or line
series), not from a visible axis. An integration test renders the chart with all axes shown and all hidden and asserts
that every bar and marker keeps the same position relative to the plot height.

## 6. Rendering strategy

* `rendering/layout.ts` (pure): legend rows, stacked value axes (first axis of a side next to the plot), category axis
  (horizontal → rotated → thinned), plot rectangle, and the category band scale. Outer axes are dropped when the plot
  would get less than 40 % of the width; the number dropped is reported.
* `rendering/geometry.ts` (pure): column rectangles (baseline = 0 clamped into the domain), line polylines with gap /
  connect handling and **geometric clipping** to the plot band (Liang–Barsky on y), so extreme out-of-range values never
  produce huge SVG coordinates.
* `rendering/renderer.ts`: D3 data joins into fixed SVG layers — gridlines, columns, lines, indicators, labels (with 2D bounding-box collision detection and optional background pills), axes,
  category axis, interaction overlay, two independent legend panels, warning line.
* `utils/format.ts`: Power BI `valueFormatter` wrapper with deterministic formatting precedence (element custom > series custom > dynamic point format > measure format > auto), display units (`Auto`, `None`, `K`, `M`, `B`, `T`, `Custom`), decimal precision (`0–6`), and double-scaling prevention for percentages/embedded scales.
* `data/dataTransform.ts`: extracts per-point and per-member **Dynamic Format Strings** from `DataViewValueColumn.objects[i].general.formatString` alongside `getFormatStringByColumn`.

## 7. Formatting pane architecture

`src/formatting/formattingModel.ts` builds a `FormattingModel` directly (no utils wrapper):

* **Series** and **Series ranges & axes** cards: one group with a `container`; one `containerItem` per distinct measure.
  Slices are conditional (line-only options only for lines; manual min/max only in manual modes; automatic options only
  when a side is automatic). Empty manual boxes are pre-filled with the bound currently drawn.
* Global cards use object-level descriptors and named groups (rendered as sections): **X-axis** (Values, Title, Axis
  line and ticks, Layout), **Column axis** and **Line axis** (Values, Title, Axis line and ticks), **Gridlines**, plus
  legend, data labels and warnings. Cards with an On/Off switch bind it to `<object>.show` via `topLevelToggle`.
* Custom axis colour pickers are only shown when *Use series colors* is off (they stay in the revert list).
* Every card lists `revertToDefaultDescriptors` for all its properties.

Settings are read back by `src/settings.ts` with defaults, enum validation and clamping of cosmetic values; manual
range values are passed through untouched.

## 8. Interactions

| Interaction | Implementation |
|---|---|
| Tooltip | transparent overlay over the plot; x → category via the band step (gaps included); `tooltipService.show` with every visible series' real value and tooltip-well measures |
| Selection & Drill | click / Ctrl / Shift / Meta → `selectionManager.select(categoryId, multi)`; chained `withCategory` across active hierarchy levels (`Parent · Child` when expanded) enables native Power BI Drill Down, Drill Up, Next Level, Expand All, and context-menu drill (`capabilities.json` `drilldown.roles: ["category"]`) |
| Clear | click on empty area or Esc → `selectionManager.clear()` |
| Bookmarks | `registerOnSelectCallback` re-syncs the selection |
| Context menu | `selectionManager.showContextMenu` |
| Highlighting | from `highlights[]` |
| Legend | checkbox per series: click / Enter / Space toggles that series only; All / None buttons; local state keyed by series key, never sent to the selection manager |
| Keyboard | overlay is focusable: ← → Home End move, Enter/Space select, Esc clear |
| Dashboard tiles | all of the above disabled when `allowInteractions` is false |

## 9. Technical constraints and risks

| Constraint / risk | Mitigation |
|---|---|
| No legend/grouping field with multiple measures | documented; one measure per group as alternative |
| Many categories × series → many SVG nodes | top-5000 reduction, label thinning, marker suppression on narrow bands; 3,000-category test |
| Many axes consume width | outer axes dropped with a warning; axes can be turned off |
| Formatting containers require a current host | documented |
| Behaviour in the real host not yet validated | Phase 6 Desktop validation checklist |
| Text measuring cost | canvas measurement with a cache |

## 10. Module map

```
src/visual.ts                    IVisual: host wiring, update pipeline, selection, tooltips
src/settings.ts                  defaults + parsing of persisted format objects
src/data/types.ts                model and settings types
src/data/dataTransform.ts        DataView → ChartModel
src/scales/rangeEngine.ts        per-series range computation
src/scales/scaleResolver.ts      scale groups, axis plan
src/rendering/layout.ts          geometry of legend, axes, plot
src/rendering/geometry.ts        per-series column/line geometry, clipping
src/rendering/renderer.ts        D3 SVG renderer
src/interactions/tooltip.ts      tooltip items
src/formatting/formattingModel.ts  Format pane
src/utils/format.ts              number formatting
src/utils/textMeasure.ts         text measuring / truncation
```
