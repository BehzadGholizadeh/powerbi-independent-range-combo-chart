# Technical limitations

| # | Limitation | Why | Closest practical alternative |
|---|---|---|---|
| 1 | **No Legend / series-grouping field** (e.g. one series per Region from a single measure). | Combining a dynamic series grouping with multiple measures in two wells creates a measures × groups matrix; per-series formatting can then not be keyed reliably to a stable measure. | Create one measure per group, e.g. `Sales North = CALCULATE([Sales], Region[Name] = "North")`, and add them to the wells. |
| 2 | Same measure in **both** Column and Line wells shares one set of series settings. | Power BI stores per-measure formatting by the measure's query name, which is identical for both. | Create a second measure (`Sales (line) = [Sales]`). |
| 3 | **Legend click visibility is not saved** with the report. | `persistProperties` is not available to report consumers in reading view; using it in edit mode only would behave inconsistently. | Use **Series → Show** for a permanent hide. |
| 4 | Category axis is **categorical**, not continuous (dates are evenly spaced, no time-scale gaps). | Matches the standard combo chart's categorical mode; a continuous time axis would require a different mapping and binning. | Use a date-hierarchy level (Month, Week) as the category. |
| 5 | Up to **5,000 categories** are loaded (top-N data reduction); no horizontal scrolling. | Keeps SVG node counts manageable. Labels/markers are thinned automatically when crowded. | Filter or aggregate to fewer categories. |
| 6 | Many visible axes need width; in narrow visuals the **outermost axes are hidden** (warning shown). | Plot area is kept at ≥ 40 % of the width. | Turn off **Show value axis** for less important series, or use data labels/tooltips. |
| 7 | **Zero lines of different series are not aligned** when ranges contain negatives. | Each scale is independent by design. | Use Manual ranges symmetric around 0 (e.g. −150…150 and −10 %…10 %) or put the series in the same scale group. |
| 8 | Out-of-range highlighting of **line segments** is by clipping only (no dashed overflow styling). | Kept simple and readable. | Tooltip notes and ▲/▼ indicators mark out-of-range points. |
| 9 | Visual text (warnings, landing message, ARIA labels) is **English only**. | Localization (`stringResources`) not implemented; `pbiviz package` lists it as a recommended feature. | Add `stringResources/*.resjson` and `host.createLocalizationManager()`. |
| 10 | Format-pane number boxes accept any number; **range validity is reported in the chart**, not blocked in the pane. | The Formatting Model API has no cross-field validation (min < max). | Warning line + tooltip explain the fallback. |
| 11 | Per-series "Series" drop-down containers require a Power BI version that supports Formatting Model containers (API 5.x hosts; current Desktop and service). | SDK feature. | Update Power BI Desktop. |
| 12 | Axis **title text** is set per series, not per axis card; one *Use series colors* switch covers labels, title and line of all axes of a kind. | Each axis belongs to one series; a single card-level title would label every column axis identically. | Use *Series ranges & axes → Axis title*. |
| 13 | X-axis rotation offers fixed angles (Auto, 0°, 45°, 90°); no word-wrapping of category labels. | Kept predictable; wrapping requires multi-line text layout in SVG. | Use 45°/90° or a label interval. |
| 14 | Gridlines follow one series' scale (first visible column or line series). | With independent scales there is no shared value grid. | Choose the reference kind in the Gridlines card, or turn gridlines off. |
| 15 | Not certified by Microsoft (AppSource certification is a separate submission process). | — | Distribute as an organisational visual. |

## What has *not* been verified

* The visual has **not been loaded into Power BI Desktop or the Power BI service** in this environment
  (no Power BI host available here). Behaviour against the real host was verified with unit/integration tests
  using a fake host that follows the API typings, plus a browser harness rendering the real visual class.
  Please do a smoke test in Desktop after import — see the checklist in [test-report.md](test-report.md#power-bi-desktop-validation-checklist).
* `pbiviz start` (live developer visual) was not run: creating the dev certificate needs PowerShell 7 (`pwsh`), which is not installed on this machine. It does not affect the packaged `.pbiviz`.
