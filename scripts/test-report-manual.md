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
