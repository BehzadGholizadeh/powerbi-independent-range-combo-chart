# User guide

> Applies to v0.1.0. The visual has not yet been validated in Power BI Desktop; please report differences as issues.

## Import the visual

1. Get the `.pbiviz` file (GitHub Release asset, or `npm run build` → `dist/`).
2. Power BI Desktop → **Visualizations** pane → **… (Get more visuals)** → **Import a visual from a file**.
3. Select the file and confirm the prompt. The visual appears as **Independent Range Combo Chart**.

In the Power BI service, import it the same way in an editable report, or ask an administrator to add it as an
organisational visual.

## Use it in a report

1. Add the visual to the canvas.
2. Drag a field to **X-axis (Category)** — e.g. Month, Store or Product.
3. Drag one or more measures to **Column values** (each becomes a clustered column series).
4. Drag one or more measures to **Line values** (each becomes a line series).
5. Optionally drag a field to **Legend (dynamic series)**. Each measure that varies by legend item is drawn once
   per item, e.g. one SWITCH-based measure × an Indicator field → one series per indicator. See
   [Dynamic series with the Legend field](dynamic-legend.md).
6. Optionally drag measures to **Tooltips**.

To try it with synthetic data, load [`examples/sample-data.csv`](../examples/sample-data.csv): Month → X-axis;
SalesAmount, SalesQuantity → Column values; ProfitMarginPct, AvgBasketValue, CustomerCount → Line values.

## Configure Column series and Line series

Open the **Series** card and choose the series in the **Series** drop-down.

| Setting | Column series | Line series |
|---|---|---|
| Show | ✅ | ✅ |
| Fill / line colour | ✅ | ✅ |
| Transparency | ✅ | ✅ |
| Stroke width, line style (solid/dashed/dotted) | — | ✅ |
| Show markers, marker size | — | ✅ |
| Blank values (gap / connect) | — (blanks show no column) | ✅ |
| Data labels, display units, decimal places | ✅ | ✅ |

Range and axis settings for each series are in the **Series ranges & axes** card (below).

## How the chart works

Every series (each measure in **Column values** or **Line values**) is drawn against **its own vertical scale**.
The bottom of the plot is that series' *minimum display value* and the top is its *maximum display value*.
Changing one series' range never moves any other series.

Because there is no common value axis, read values from:

* the series' own **value axis** (drawn in the series colour, left or right, title = series name),
* **data labels**, or
* the **tooltip**, which always shows the real, unscaled value (and says *above/below display range* when a
  value is outside a manual range).

## Format pane overview

| Card | What it holds |
|---|---|
| **Series** | Per series (choose it in the **Series** drop-down): Show, colour, transparency, line width & style, markers, blank handling, data labels, display units, decimal places |
| **Series ranges & axes** | Per series: range mode, minimum, maximum, include zero, auto padding, nice rounding, values outside range, scale group, show value axis, axis position, axis title |
| **Legend** | On/off, top/bottom, text size and colour |
| **X-axis** | On/off; labels, text size/colour, rotation, label interval; title, title text/size/colour; axis line and colour; tick marks; space between categories |
| **Column axis (Y)** | On/off for all column-series axes; labels, text size, series or custom colours, label density; title and title size; axis line; tick marks |
| **Line axis (secondary Y)** | the same options for line-series axes |
| **Gridlines** | On/off, which scale they follow (first column or first line series), colour, thickness, style |
| **Data label text** | Text size and colour for all data labels |
| **Range warnings** | Show/hide the red warning line under the chart |

The Series drop-down means the pane has the same size whether you bind 2 or 20 measures.
Settings are stored on the measure itself, so re-ordering fields in the wells keeps each series' settings.

## Range modes

| Mode | Minimum | Maximum |
|---|---|---|
| **Auto** (default) | from data | from data |
| **Manual (min & max)** | your value | your value |
| **Manual minimum, auto maximum** | your value | from data |
| **Auto minimum, manual maximum** | from data | your value |

When you switch to a manual mode, the **Minimum/Maximum** boxes are pre-filled with the bound currently drawn.
That pre-filled number is only stored once you edit it; until then the side keeps behaving automatically.

### Options for the automatic side(s)

| Option | Effect | Default (Column / Line) |
|---|---|---|
| **Include zero** | The range always contains 0, so columns start at 0. | On / Off |
| **Auto padding %** | Extra space as % of the data span so points don't touch the edges. Never pads past 0 for all-positive (or all-negative) data. | 5 % / 10 % |
| **Round to nice values** | Extends the automatic bound outward to a round tick value (e.g. 497 → 500). | On / On |

*Tight range* = Include zero off, padding 0, nice rounding off.

Manual values are **never** padded, rounded or zero-extended.

### Invalid manual ranges

If minimum ≥ maximum, the chart **does not change your numbers**. It shows that series with the automatic
range and prints a warning under the chart, e.g.
`Profit Margin: Manual minimum (100) must be less than manual maximum (50) – the automatic range is shown instead.`
(The warning line can be turned off in **Range warnings**.)

### Values outside a manual range — "Values outside range"

| Setting | Columns | Lines |
|---|---|---|
| **Clip and show indicator** (default) | bar is cut at the plot edge; a ▲ or ▼ marker is drawn at the edge | the line is geometrically cut at the edge (slope preserved), no marker for the point, ▲/▼ at the edge |
| **Hide point** | bar not drawn | point not drawn; the line breaks there (or bridges it if *Blank values = Connect*) |

Tooltips still show the real value with *▲ above display range* / *▼ below display range*.

### Columns and negative values

Columns grow from 0 when 0 is inside the range; negative values grow downward. If the range doesn't include 0
(e.g. manual 100–200), columns grow from the range edge nearest to 0.

## Example — the four ranges from the requirement

| Series | Well | Range mode | Minimum | Maximum |
|---|---|---|---:|---:|
| Sales Amount | Column values | Manual (min & max) | 0 | 500,000,000 |
| Sales Quantity | Column values | Manual (min & max) | 0 | 50,000 |
| Profit Margin | Line values | Manual (min & max) | 0 | 100 |
| Average Basket Value | Line values | Manual (min & max) | 0 | 2,000,000 |

1. Format pane → **Series ranges & axes**.
2. **Series** drop-down → *Sales Amount (Column)* → Range mode *Manual (min & max)* → Minimum `0`, Maximum `500000000`.
3. Repeat for the other three series. Customer Count can stay on *Auto*.

## Sharing a scale between selected series (optional)

Sometimes two series *should* be compared on one scale (Actual vs Target). Give them the same non-zero
**Share scale with group** number. Their range becomes the union of their individual ranges, and only one axis
is drawn for the group (titled with all member names). `0` (default) = own independent scale.

## Axes and gridlines

Every series always has an **internal scale** that positions it. A visible axis is only an optional *view* of that
scale. You can therefore hide any or all axes — for a clean, minimalist chart — without changing where any column or
line is drawn.

### Which axes are shown

An axis is drawn for a series when **both** are on:

1. **Series ranges & axes → Show value axis** for that series (default: on), and
2. the **Column axis (Y)** card switch for column series, or the **Line axis (secondary Y)** card switch for line series.

| Goal | How |
|---|---|
| Hide every axis with one click | turn off **Global axis visibility → Show all axes** (restores all lower-level settings when turned back on) |
| Hide all Column axes (keep Line axes) | turn off the **Column axis (Y)** card switch |
| Hide all Line axes (keep Column axes) | turn off the **Line axis (secondary Y)** card switch |
| Keep one axis per kind | leave the cards on, turn *Show value axis* off for the other series |
| Hide the X-axis | turn off the *X-axis* card |
| Fully minimalist chart | turn off **Show all axes** (and optionally Gridlines and Legend) |

Axes on the same side are stacked outward in field-well order; **Axis position** (left/right) is per series.
If the visual is too narrow, the outermost visible axes are hidden automatically (the plot keeps ≥ 40 % of the width)
and the warning line says how many; the series are still drawn and remain in tooltips.

### Value-axis formatting (Column axis / Line axis cards)

| Group | Options |
|---|---|
| Values | Labels on/off, text size, **Use series colors** (on: labels, title and line use each series' colour; off: choose a text colour and line colour), label density (Auto / Low / Medium / High) |
| Numbers | Format mode (Inherit / Automatic / Custom), Display units (Inherit series / Auto / None / K / M / B / T / Custom), Decimal places (`0–6` or Auto) |
| Title | Title on/off, title text size. The title **text** is set per series in *Series ranges & axes → Axis title* (empty = series name). |
| Axis line and ticks | Axis line on/off (+ colour when series colours are off), tick marks on/off |

## Data Labels, Number Formatting & Tooltips

* **Column data labels** & **Line data labels** cards: independent on/off switches, positions (**Column**: Auto, Outside end, Inside end, Inside center, Inside base; **Line**: Auto, Above, Below, Center), text size, colour, bold, optional contrast background pill, format mode, display units, and decimal precision. Dense labels use automatic collision detection to stay readable.
* **Tooltips** card: on/off switch, format mode, display units (defaults to **None** so full values are shown), and decimal precision.
* **Dynamic Format Strings**: measures with Power BI Dynamic Format Strings (including `SWITCH` measures split by **Column legend** or **Line legend**) preserve each category's own currency, percentage, or numeric format across data labels, axes, and tooltips.

## Hierarchical Drill Down & Drill Up

* Drag a hierarchy or multiple fields (e.g., `Year → Quarter → Month → Day`, `Region → City → Store`, or `Category → Subcategory → Product`) into **X-axis (Category)**.
* Use Power BI's native visual header buttons (**Drill Up**, **Turn on Drill Down**, **Go to Next Level**, **Expand All Down One Level**) or the right-click context menu.
* Drilling updates both Column and Line series together while preserving **Column legend** / **Line legend** visibility states, independent scales, manual min/max ranges, Data Labels, and Tooltips.

### X-axis formatting

| Group | Options |
|---|---|
| Values | Labels on/off, text size, colour, rotation (Auto / Horizontal / 45° / Vertical), show every Nth label (0 = automatic thinning) |
| Title | Title on/off (default off), title text (empty = category field name), size, colour |
| Axis line and ticks | Axis line on/off and colour, tick marks on/off |
| Layout | Space between categories |

### Gridlines

Gridlines follow the internal scale of the first visible column series (or the first visible line series, selectable),
so they stay correct even when every axis is hidden. Colour, thickness and solid/dashed/dotted style are configurable.

### Axis minimum and maximum

An axis always shows exactly the display range of its series. Set the minimum/maximum (Auto or Manual) in
**Series ranges & axes** for that series — there is no separate, conflicting axis range.

## Number formatting

* Tooltips use the measure's own format string (as defined in the model), full value, no display units.
* Data labels and axis ticks use the series' **Display units** (Auto, None, Thousands, Millions, Billions, Trillions)
  and **Decimal places** (empty = automatic). Auto chooses K from 10,000, M from 1,000,000, bn from 1,000,000,000.

## Interaction

| Action | Result |
|---|---|
| Hover anywhere over a category | one tooltip with all visible series for that category (+ Tooltips-well measures) |
| Click a category | selects it and cross-filters/highlights other visuals; other categories are dimmed |
| Ctrl/Shift + click | add/remove categories from the selection |
| Click empty area / Esc | clear selection |
| Right-click | Power BI context menu (drill through, include/exclude, …) |
| Click a legend item (checkbox) | hides/shows **that** series only for this session; other items keep their state (no Ctrl needed); remaining series re-cluster |
| **All** / **None** in the legend | show every series (also resets the legend) / hide every series |
| Keyboard | Tab to the chart, ← → / Home / End to move between categories, Enter/Space to select, Esc to clear; legend items are Tab-focusable, Enter or Space toggles |

**Show** in the Series card hides a series permanently (saved with the report, removed from the legend).
The legend click is a temporary, per-viewer toggle. It does not filter other visuals or change report filters.

When another visual cross-highlights this one, columns show the highlighted part in full colour over a faded
full bar; line markers without a highlighted value are dimmed.

## Themes and accessibility

* Default series colours come from the report theme (data colours).
* In Windows high-contrast mode all series and text use the high-contrast foreground colour.
* The plot and legend items expose ARIA labels.
