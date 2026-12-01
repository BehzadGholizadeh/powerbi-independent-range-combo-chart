# Test report

Generated 2026-11-29 · Vitest 3.2.4 (jsdom) · Node v24.18.0

**Automated result: 224 / 224 passed, 0 failed (17 test files).**

> Automated tests use a fake Power BI host that follows the API typings. They do **not** replace validation in
> Power BI Desktop — see the [Desktop checklist](#power-bi-desktop-validation-checklist), which has not been executed yet.

## Requirement scenarios → tests

| Scenario | Covered by |
|---|---|
| One Column series and one Line series | integration › one column series and one line series; unit/model › one column + one line series |
| Multiple Column series | integration › multiple column series are clustered side by side |
| Multiple Line series | integration › multiple line series each get their own path |
| Multiple Column and Line series simultaneously | integration › columns and lines together …; unit/model › multiple measures per well |
| Series with significantly different magnitudes | integration › … all use the full plot height; unit/scaleResolver › every series gets its own domain |
| Independently configured ranges | unit/scaleResolver › the example table from the spec; › changing one series' range never changes another |
| Auto range mode | unit/rangeEngine › computeRange – auto mode |
| Manual range mode | unit/rangeEngine › computeRange – manual mode; integration › axis tick labels reflect each series' own range |
| Negative values | unit/rangeEngine (all-negative, mixed); unit/geometry › negative values grow down; integration › negative values draw below the zero line |
| Zero values | unit/rangeEngine › all zeros; unit/geometry › zero values give zero-height bars |
| Missing and null values | unit/model › null … become null; unit/geometry › blanks leave gaps / can be connected; integration › null / missing values; tooltips › (Blank) |
| Values outside manual ranges | unit/rangeEngine › counts values outside; unit/geometry › clip / hide modes, extreme outlier; integration › clipped with indicators / hidden; tooltip › flags values outside |
| Invalid manual range | unit/rangeEngine › invalid manual range … warning; integration › invalid manual range shows a visible warning |
| Hidden series | integration › series hidden in the format pane; legend click toggles; hiding every series; unit/scaleResolver › hidden series are excluded |
| Resizing | integration › re-renders to the new viewport; very small viewport hides outer axes; unit/layout › layout always fits the viewport |
| Tooltip correctness | unit › tooltips; integration › hover shows all visible series for the category under the mouse |
| Selection and cross-filtering | integration › click selects; ctrl-click; bookmarks; background click clears; context menu |
| Highlighting | integration › cross-highlighting; unit/geometry › highlights; unit/model › highlights carried through |
| Keyboard and dashboard tiles | integration › arrow keys …; legend items focusable; no selection when host disallows interactions |
| Format pane model | unit › format pane model; integration › getFormattingModel returns a per-series container |
| Performance smoke test | integration › thousands of categories render without error (3,000 categories) |
| Axis visibility (hide some or all axes) | unit/axisLayout › value axis visibility; integration/axisControls › same relative geometry with all axes shown and all axes hidden; per-series Show value axis off |
| Axis formatting (labels, ticks, line, titles, colours, density, rotation, interval) | unit/axisLayout › X-axis controls, label density; integration/axisControls › value axis formatting, X-axis formatting |
| Gridlines independent of visible axes | unit/axisLayout › gridlines follow an internal scale; integration/axisControls › gridlines |
| Dynamic Line series (one measure + Legend, 2 and 5 items) | unit/dynamicSeries › one dynamic Line measure with two legend items; five legend items … own scale |
| Dynamic Column series | unit/dynamicSeries › one dynamic Column measure …; integration/dynamicLegend › one series per legend item |
| Dynamic Line and Column together | unit/dynamicSeries › dynamic Column and dynamic Line together …; integration/dynamicLegend › two dynamic Column series and two dynamic Line series |
| Traditional measures combined with dynamic series | unit/dynamicSeries › a traditional measure next to a dynamic one is drawn once; traditional measures without a Legend are unchanged |
| Independent ranges for dynamic series | unit/dynamicSeries › the example table …; integration/dynamicLegend › colour and manual range set on one item apply to that item only |
| Adding, removing and re-ordering legend items (stable identity) | unit/dynamicSeries › stable identity of legend items; integration/dynamicLegend › hidden state follows the item, not its position |
| Multi-select legend (toggle, All / None, keyboard, no cross-filter) | integration/dynamicLegend › multi-select legend |
| Null, blank and negative values in dynamic series | unit/dynamicSeries › values of dynamic series; integration/dynamicLegend › negative and blank values |
| Axes hidden with dynamic series | integration/dynamicLegend › hiding every axis keeps each dynamic series' relative geometry |
| Two independent Legend panels (Column Legend & Line Legend) | unit/dynamicSeries › two independent legends; integration/dynamicLegend › two independent Legend panels, independent multi-select |
| Column & Line Data Labels (positions, bold, background, collision detection) | integration/dataLabelsFormatting › Column and Line Data Labels |
| Number formats (integer, decimal, %, currency, negative, zero, blank, locale) | unit/numberFormatting › number format types |
| Display units (Auto, None, K, M, B, T, Custom) & decimal precision | unit/numberFormatting › display units and decimal precision |
| Dynamic Format Strings (per-member & per-point) in labels, axes & tooltips | unit/numberFormatting › dynamic format strings in DataView; integration/dataLabelsFormatting › Dynamic format strings, axis numbers and tooltips |
| Native Drill Down / Drill Up / Expand All across Date, Store & Product hierarchies | integration/drilldown (8 tests) |
| Global & Bulk Axis Visibility (Show All Axes override, Column/Line bulk switches, drill & gridline independence) | integration/bulkAxisVisibility (7 tests) |
| External Store Filtering / Cross-Highlighting & Standard Power BI Sorting (category & measure sort, hierarchy sort) | integration/filteringAndSorting (5 tests) |
| Generic Power BI Sorting (Daily Date, Year-Month, Drill Hierarchy, Text, Numeric, Measure Sort, Dynamic Category Swap) | integration/genericSorting (6 tests) |
| Configurable Scale Grouping (Independent, Shared by Type, Unified, pixel-coordinate equality, mode switching & preservation) | integration/scaleGrouping (8 tests) |

Range calculations are tested independently from rendering: `tests/unit/rangeEngine.test.ts` and
`tests/unit/scaleResolver.test.ts` import only the pure range modules (no DOM, no host).

## Build verification

Run as part of `npm run build` and in CI (`.github/workflows/ci.yml`):

| Step | Expected |
|---|---|
| `npm run typecheck` | no errors |
| `npm run lint` (`eslint-plugin-powerbi-visuals`) | no errors |
| `npm test` | all tests pass |
| `pbiviz package` | *Build completed successfully*; only *Localizations* listed as a missing recommended feature |

## Browser harness check

`npm run harness` renders the production `Visual` class with synthetic data in a browser (fake host, not Power BI).
Last checked for v0.1.0: five series with magnitudes from 10¹ to 10⁸ each use the full plot height; manual ranges with
clipping indicators; negative columns and blanks; percent axis ticks; a 340×240 tile dropping outer axes; tooltip and
selection dimming. Axis controls (feature/axis-controls): a chart with every axis, gridline and the legend hidden keeps
all series on their own scales; a chart with neutral axis colours, a per-series axis title, vertical X labels, an X-axis
title and dashed gridlines renders as configured. Dynamic legend (feature/dynamic-multiselect-legend, scenario 7): one
"Dynamic Column" and one "Dynamic Line" measure split by Indicator render as two column and two line series, each
on its own axis; unchecking two legend items hides exactly those two while the remaining series keep their scales.

## Power BI Desktop validation checklist

**Status: not executed.** To be completed in Phase 6 with `examples/sample-data.csv`
(Month on X-axis; SalesAmount, SalesQuantity in Column values; ProfitMarginPct, AvgBasketValue, CustomerCount in
Line values). Record Desktop version, date and result for each item.

| # | Check | Result |
|---|---|---|
| 1 | Import `.pbiviz`; the visual appears with its icon | not run |
| 2 | Each series uses its own scale; small series are not compressed | not run |
| 3 | Series drop-down lists every measure in both cards | not run |
| 4 | Manual ranges from the user guide example apply to one series only | not run |
| 5 | min ≥ max shows a warning and the automatic range for that series only | not run |
| 6 | Out-of-range values: clip indicators and hide mode | not run |
| 7 | Negative values, zeros and blanks | not run |
| 8 | Tooltips show real values; Tooltips-well measures appear | not run |
| 9 | Click/Ctrl-click cross-filters other visuals; other visuals highlight this one | not run |
| 10 | Right-click context menu; bookmarks restore selection | not run |
| 11 | Legend click hides/shows a series | not run |
| 12 | Resizing from full page to a small tile | not run |
| 13 | Theme change updates default colours | not run |
| 14 | Settings persist after save/reopen and after reordering fields | not run |
| 15 | Rendering performance with ~1,000+ categories | not run |
| 16 | Column axis / Line axis / X-axis / Gridlines cards: each switch and option changes only the visible axis elements; series positions unchanged | not run |
| 17 | All axes, gridlines and legend off: minimalist chart renders correctly | not run |

### Dynamic multi-select Legend (#11)

Setup: create the `Metric Selector` table and the `Dynamic Column` / `Dynamic Line` / `Dynamic Metric` measures from
[dynamic-legend.md](dynamic-legend.md) over `examples/sample-data.csv` (e.g. `"Sales" → SUM(SalesAmount)`,
`"Quantity" → SUM(SalesQuantity)`, `"Margin" → AVERAGE(ProfitMarginPct)`, `"Average Basket" → AVERAGE(AvgBasketValue)`).

| # | Check | Result |
|---|---|---|
| 18 | Dynamic Line: `[Dynamic Metric]` in Line values + Indicator in Legend → one line per indicator (2 and 5 items) | not run |
| 19 | Dynamic Column: `[Dynamic Metric]` in Column values + Legend → one clustered column per indicator | not run |
| 20 | Dynamic Line and Column together (`[Dynamic Column]` + `[Dynamic Line]`) → BLANK() indicators are not drawn in the other well | not run |
| 21 | Regular measure next to a dynamic one (e.g. SalesAmount in Column values) is drawn once | not run |
| 22 | Series / Series ranges & axes cards list one entry per indicator; a colour and a manual range set on one indicator apply to that indicator only | not run |
| 23 | Per-indicator settings persist after save/reopen and after re-ordering / adding / removing indicators (slicer or filter on Indicator) | not run |
| 24 | Legend checkboxes: several items toggled independently without Ctrl; All / None; other visuals are **not** filtered | not run |
| 25 | Hiding one indicator leaves the other series' scales unchanged | not run |
| 26 | Axis cards (column/line/X/gridlines) work with dynamic series; all axes hidden keeps series rendering | not run |

## All automated test cases

### tests/integration/axisControls.test.ts — 13/13 passed

| Suite | Test | Result |
|---|---|---|
| hiding axes never changes how series are positioned | same relative geometry with all axes shown and all axes hidden | ✅ pass |
| hiding axes never changes how series are positioned | per-series 'Show value axis' off hides that axis only; the series is still drawn | ✅ pass |
| value axis formatting | labels, tick marks, axis line and title can each be hidden | ✅ pass |
| value axis formatting | custom label and line colours replace series colours when 'Use series colors' is off | ✅ pass |
| value axis formatting | title font size and per-series title text | ✅ pass |
| gridlines | drawn from the internal scale even when all axes are hidden | ✅ pass |
| gridlines | thickness, style and colour are applied; can be turned off | ✅ pass |
| X-axis formatting | title shows the category field name or custom text | ✅ pass |
| X-axis formatting | vertical rotation, tick marks, label interval, axis line toggle | ✅ pass |
| X-axis formatting | labels can be hidden while keeping the axis line | ✅ pass |
| format pane | separate Column-axis, Line-axis and Gridlines cards with On/Off switches | ✅ pass |
| format pane | custom colour pickers appear only when series colours are off | ✅ pass |
| format pane | per-series axis title is in the Series ranges & axes card | ✅ pass |

### tests/integration/dynamicLegend.test.ts — 13/13 passed

| Suite | Test | Result |
|---|---|---|
| dynamic Legend renders one series per legend item | two dynamic Column series and two dynamic Line series, each in the legend with its own checkbox | ✅ pass |
| dynamic Legend renders one series per legend item | every dynamic series has its own value axis | ✅ pass |
| multi-select legend | clicking several items hides each one; earlier choices are kept (no Ctrl needed) | ✅ pass |
| multi-select legend | hiding one item does not change another item's scale | ✅ pass |
| multi-select legend | None hides every series (empty but valid chart); All shows every series again (reset) | ✅ pass |
| multi-select legend | legend toggling never calls the selection manager (no report filter is changed) | ✅ pass |
| multi-select legend | Space toggles an item from the keyboard | ✅ pass |
| multi-select legend | hidden state follows the item, not its position, when items are re-ordered, added or removed | ✅ pass |
| multi-select legend | All / None buttons can be switched off in the format pane, and are absent on dashboard tiles | ✅ pass |
| format pane and settings for dynamic series | one container item per legend item, persisted on the item's identity | ✅ pass |
| format pane and settings for dynamic series | colour and manual range set on one item apply to that item only | ✅ pass |
| axes with dynamic series | hiding every axis keeps each dynamic series' relative geometry | ✅ pass |
| axes with dynamic series | negative and blank values in a dynamic series render without errors | ✅ pass |

### tests/integration/visual.test.ts — 32/32 passed

| Suite | Test | Result |
|---|---|---|
| rendering scenarios | one column series and one line series | ✅ pass |
| rendering scenarios | multiple column series are clustered side by side within each category | ✅ pass |
| rendering scenarios | multiple line series each get their own path | ✅ pass |
| rendering scenarios | columns and lines together, with very different magnitudes, all use the full plot height | ✅ pass |
| rendering scenarios | negative values draw below the zero line | ✅ pass |
| rendering scenarios | null / missing values: no bar and a gap in the line | ✅ pass |
| rendering scenarios | values outside a manual range: clipped with indicators (default) | ✅ pass |
| rendering scenarios | values outside a manual range: hidden when configured | ✅ pass |
| rendering scenarios | invalid manual range shows a visible warning (values are not silently changed) | ✅ pass |
| rendering scenarios | warnings can be switched off | ✅ pass |
| rendering scenarios | axis tick labels reflect each series' own range | ✅ pass |
| visibility | series hidden in the format pane are not drawn, not in the legend, and others re-cluster | ✅ pass |
| visibility | legend click toggles a series off and on (session-level) | ✅ pass |
| visibility | hiding every series leaves an empty but valid chart | ✅ pass |
| resizing | re-renders to the new viewport | ✅ pass |
| resizing | very small viewport hides outer axes and says so | ✅ pass |
| tooltips | hover shows all visible series for the category under the mouse | ✅ pass |
| selection and cross-filtering | click selects a category and dims the others | ✅ pass |
| selection and cross-filtering | ctrl-click multi-selects | ✅ pass |
| selection and cross-filtering | selection set from outside (bookmarks) is reflected | ✅ pass |
| selection and cross-filtering | background click clears the selection | ✅ pass |
| selection and cross-filtering | right-click opens the Power BI context menu for the category | ✅ pass |
| selection and cross-filtering | cross-highlighting: highlighted part drawn over a faded full bar | ✅ pass |
| keyboard and host capabilities | arrow keys move the focused category and Enter selects it | ✅ pass |
| keyboard and host capabilities | legend items are focusable buttons toggled with Enter | ✅ pass |
| keyboard and host capabilities | no selection or legend toggling when the host disallows interactions (dashboard tiles) | ✅ pass |
| misc | empty data view shows the landing message | ✅ pass |
| misc | data labels are drawn per series when enabled | ✅ pass |
| misc | line style, width and transparency are applied | ✅ pass |
| misc | high-contrast mode uses the theme foreground colour | ✅ pass |
| misc | getFormattingModel returns a per-series container | ✅ pass |
| misc | thousands of categories render without error | ✅ pass |

### tests/unit/axisLayout.test.ts — 14/14 passed

| Suite | Test | Result |
|---|---|---|
| value axis visibility | Column axis off removes only column axes and widens the plot | ✅ pass |
| value axis visibility | Line axis off removes only line axes | ✅ pass |
| value axis visibility | everything hidden: the plot uses the whole viewport | ✅ pass |
| value axis visibility | hiding labels, ticks and titles shrinks the space reserved per axis | ✅ pass |
| value axis visibility | label density changes the number of ticks | ✅ pass |
| value axis visibility | per-series axis title overrides the series name | ✅ pass |
| internal scales are independent of visible axes | resolved domains are identical whether axes are shown or hidden | ✅ pass |
| internal scales are independent of visible axes | gridlines follow an internal scale and remain when every axis is hidden | ✅ pass |
| internal scales are independent of visible axes | gridline reference can be the line scale; gridlines can be turned off | ✅ pass |
| X-axis controls | rotation can be forced to horizontal, 45° or vertical | ✅ pass |
| X-axis controls | forced horizontal labels are thinned instead of overlapping | ✅ pass |
| X-axis controls | label interval shows every Nth label | ✅ pass |
| X-axis controls | title uses the category field name unless text is set, and reserves height | ✅ pass |
| X-axis controls | labels off keeps the axis line but frees the label height | ✅ pass |

### tests/unit/dynamicSeries.test.ts — 18/18 passed

| Suite | Test | Result |
|---|---|---|
| dynamic series from one measure + Legend field | one dynamic Line measure with two legend items gives two Line series named after the items | ✅ pass |
| dynamic series from one measure + Legend field | five legend items give five Line series, each with its own scale | ✅ pass |
| dynamic series from one measure + Legend field | one dynamic Column measure with several legend items gives Column series | ✅ pass |
| dynamic series from one measure + Legend field | dynamic Column and dynamic Line together: members a measure leaves blank are skipped | ✅ pass |
| dynamic series from one measure + Legend field | a traditional measure next to a dynamic one is drawn once (it does not vary by legend item) | ✅ pass |
| dynamic series from one measure + Legend field | traditional multiple measures without a Legend field are unchanged | ✅ pass |
| dynamic series from one measure + Legend field | a single legend item still produces a series named after the item | ✅ pass |
| dynamic series from one measure + Legend field | two dynamic measures with the same item names are disambiguated by measure name | ✅ pass |
| per-series configuration of dynamic series | settings are read from the legend item's own object and persisted with its identity | ✅ pass |
| per-series configuration of dynamic series | the example table: every dynamic series gets its own manual range; none affects another | ✅ pass |
| per-series configuration of dynamic series | default colours come from the item name, so they are stable and distinct | ✅ pass |
| per-series configuration of dynamic series | Show = off on one item hides only that item | ✅ pass |
| stable identity of legend items | re-ordering items keeps key → values → settings | ✅ pass |
| stable identity of legend items | adding or removing an item does not change the other items' keys or settings | ✅ pass |
| values of dynamic series | null / blank values stay null; negative values are kept | ✅ pass |
| values of dynamic series | an item with no values at all for a measure produces no series for it | ✅ pass |
| values of dynamic series | highlights are carried per legend item | ✅ pass |
| values of dynamic series | tooltip measures that vary by item are listed per item | ✅ pass |

### tests/unit/geometry.test.ts — 16/16 passed

| Suite | Test | Result |
|---|---|---|
| column geometry | positive values grow up from the zero baseline | ✅ pass |
| column geometry | negative values grow down from zero | ✅ pass |
| column geometry | zero values give zero-height bars; nulls give no bar | ✅ pass |
| column geometry | positive-only manual range (100–200): baseline is the domain minimum | ✅ pass |
| column geometry | clip mode: out-of-range bars are clamped to the edge and flagged | ✅ pass |
| column geometry | hide mode: out-of-range bars are omitted | ✅ pass |
| column geometry | highlights produce a highlighted part | ✅ pass |
| line geometry | same values on different domains land at different heights (independent scales) | ✅ pass |
| line geometry | blanks leave gaps by default | ✅ pass |
| line geometry | blanks can be connected | ✅ pass |
| line geometry | isolated single point produces no path (marker only) | ✅ pass |
| line geometry | clip mode: the polyline is geometrically clipped at the plot edge | ✅ pass |
| line geometry | clip mode with an extreme outlier never yields huge coordinates | ✅ pass |
| line geometry | hide mode: out-of-range points break the line | ✅ pass |
| line geometry | clipSegmentY | ✅ pass |
| labelStep | thins labels when bands are narrower than labels | ✅ pass |

### tests/unit/model.test.ts — 13/13 passed

| Suite | Test | Result |
|---|---|---|
| dataTransform | one column + one line series | ✅ pass |
| dataTransform | multiple measures per well, columns ordered before lines, kindIndex per kind | ✅ pass |
| dataTransform | null, undefined, empty string and NaN become null (missing data) | ✅ pass |
| dataTransform | tooltip-well measures are not series | ✅ pass |
| dataTransform | a measure in both wells yields one column and one line series with distinct keys | ✅ pass |
| dataTransform | highlights are carried through | ✅ pass |
| dataTransform | per-series objects come from the measure's metadata column | ✅ pass |
| dataTransform | no data view / no categorical → empty model | ✅ pass |
| dataTransform | measures without a category produce a single (total) row | ✅ pass |
| settings parsing | defaults differ for columns and lines | ✅ pass |
| settings parsing | manual bounds are passed through untouched, even if invalid | ✅ pass |
| settings parsing | unknown enum values fall back to defaults and numeric settings are clamped | ✅ pass |
| settings parsing | global settings parse | ✅ pass |

### tests/unit/rangeEngine.test.ts — 26/26 passed

| Suite | Test | Result |
|---|---|---|
| dataExtent | ignores null, undefined, NaN and Infinity | ✅ pass |
| dataExtent | returns null when there is no finite value | ✅ pass |
| computeRange – auto mode | tight range = exact data extent | ✅ pass |
| computeRange – auto mode | padding expands both auto sides by % of span | ✅ pass |
| computeRange – auto mode | padding never invents negative values for non-negative data | ✅ pass |
| computeRange – auto mode | padding never invents positive values for non-positive data | ✅ pass |
| computeRange – auto mode | include zero anchors at 0 and does not pad the zero side | ✅ pass |
| computeRange – auto mode | include zero with all-negative data puts 0 at the top | ✅ pass |
| computeRange – auto mode | mixed negative and positive values | ✅ pass |
| computeRange – auto mode | nice rounding extends outward | ✅ pass |
| computeRange – auto mode | single distinct non-zero value opens a ±10% window | ✅ pass |
| computeRange – auto mode | all zeros gives [0, 1] | ✅ pass |
| computeRange – auto mode | no data gives a neutral [0, 1] | ✅ pass |
| computeRange – auto mode | handles very large and very small magnitudes | ✅ pass |
| computeRange – manual mode | uses user values exactly (no padding, no nice, no zero) | ✅ pass |
| computeRange – manual mode | counts values outside the manual range without changing the range | ✅ pass |
| computeRange – manual mode | invalid manual range (min >= max) is NOT altered: falls back to auto with a warning | ✅ pass |
| computeRange – manual mode | min == max is also rejected with a warning | ✅ pass |
| computeRange – manual mode | empty manual bounds behave as auto | ✅ pass |
| computeRange – manual mode | manual min only: max stays automatic and is padded relative to the fixed min | ✅ pass |
| computeRange – manual mode | manual max only: min stays automatic | ✅ pass |
| computeRange – manual mode | manual min above all data still yields a valid range and warns | ✅ pass |
| computeRange – manual mode | manual max below all data still yields a valid range and warns | ✅ pass |
| computeRange – manual mode | nice rounding is applied to the auto side only | ✅ pass |
| helpers | columnBaseline clamps zero into the domain | ✅ pass |
| helpers | classify | ✅ pass |

### tests/unit/scaleResolver.test.ts — 6/6 passed

| Suite | Test | Result |
|---|---|---|
| independent scales | every series gets its own domain sized to its own magnitude | ✅ pass |
| independent scales | the example table from the spec: each series uses its own manual range | ✅ pass |
| independent scales | changing one series' range never changes another series' range | ✅ pass |
| independent scales | scale groups (opt-in) share the union of member ranges | ✅ pass |
| independent scales | hidden series are excluded and do not influence others | ✅ pass |
| independent scales | axis plan honours showAxis and side | ✅ pass |

### tests/unit/tooltipLayoutFormatting.test.ts — 17/17 passed

| Suite | Test | Result |
|---|---|---|
| tooltips | show real (unscaled) values of every visible series for the hovered category | ✅ pass |
| tooltips | flags values outside the display range and shows (Blank) for missing values | ✅ pass |
| tooltips | excludes hidden series and includes tooltip-well measures | ✅ pass |
| tooltips | out of bounds index returns nothing | ✅ pass |
| formatting helpers | display units and decimals | ✅ pass |
| axis tick formatting | percent axes get decimals from the ×100 step (5%, not 5.00%) | ✅ pass |
| layout | stacks left and right axes outward from the plot | ✅ pass |
| layout | resizing: the layout always fits the viewport | ✅ pass |
| layout | drops outer axes when the visual is too narrow (and reports it) | ✅ pass |
| layout | rotates category labels when they do not fit | ✅ pass |
| layout | legend wraps to new rows | ✅ pass |
| layout | categoryIndexAt maps x (including inter-band gaps) to category index | ✅ pass |
| format pane model | one Series card with a container item per series (scales to N series) | ✅ pass |
| format pane model | per-series slices use a metadata selector bound to the measure | ✅ pass |
| format pane model | line-only settings appear only for line series; manual boxes only in manual modes | ✅ pass |
| format pane model | manual mode shows min/max; empty boxes are pre-filled with the drawn bound | ✅ pass |
| format pane model | global cards are present | ✅ pass |
