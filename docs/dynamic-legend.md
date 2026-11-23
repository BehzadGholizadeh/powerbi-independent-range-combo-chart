# Dynamic series with the Legend field

> **Status:** implemented and covered by automated tests (fake Power BI host).
> **Not yet validated in Power BI Desktop.** See checklist items 18–26 in [test-report.md](test-report.md).

The **Legend (dynamic series)** field well lets one measure produce several series. Each legend item becomes its own
Column or Line series, with its own scale, range, colour and formatting. It works alongside the traditional
"one measure = one series" mode.

## How it works

Power BI evaluates every measure in the visual **once per legend item**, using that item as filter context. The
visual does not read, parse or recreate any DAX. It receives one value per category for each legend item and
draws them as separate series.

```
X-axis      Month
Legend      'Metric Selector'[Indicator]      ← Sales, Quantity, Profit, Margin, Average Basket
Line values [Dynamic Metric]                  ← evaluated 5 times, once per Indicator
            ⇒ 5 line series: Sales, Quantity, Profit, Margin, Average Basket
```

## Example: one SWITCH measure, several indicators

1. Create a disconnected selector table (**Modeling → New table**):

   ```dax
   Metric Selector =
   DATATABLE (
       "Indicator", STRING,
       { { "Sales" }, { "Quantity" }, { "Profit" }, { "Margin" }, { "Average Basket" } }
   )
   ```

2. Create the dynamic measure:

   ```dax
   Dynamic Metric =
   SWITCH (
       SELECTEDVALUE ( 'Metric Selector'[Indicator] ),
       "Sales",          [Sales Amount],
       "Quantity",       [Sales Quantity],
       "Profit",         [Profit Amount],
       "Margin",         [Profit Margin],
       "Average Basket", [Average Basket Value],
       BLANK ()
   )
   ```

3. In the visual: **X-axis** = Month, **Legend (dynamic series)** = `'Metric Selector'[Indicator]`, and
   **Line values** = `[Dynamic Metric]`. Every indicator becomes its own line with its own scale.

To get **dynamic columns** instead, put the measure in **Column values**.

## Dynamic Column and dynamic Line series together

The visual has **one** Legend field, shared by Column values and Line values (see [why](#why-there-is-one-legend-field)).
To pick which indicators are drawn as columns and which as lines, use one measure per well and return `BLANK()`
for the indicators that belong to the other well:

```dax
Dynamic Column =
SWITCH (
    SELECTEDVALUE ( 'Metric Selector'[Indicator] ),
    "Sales",    [Sales Amount],
    "Quantity", [Sales Quantity],
    BLANK ()
)

Dynamic Line =
SWITCH (
    SELECTEDVALUE ( 'Metric Selector'[Indicator] ),
    "Profit", [Profit Amount],
    "Margin", [Profit Margin],
    BLANK ()
)
```

With **Column values** = `[Dynamic Column]`, **Line values** = `[Dynamic Line]` and **Legend** = Indicator, you get:

| Series | Type | Source |
|---|---|---|
| Sales | Column | `[Dynamic Column]` for Indicator = Sales |
| Quantity | Column | `[Dynamic Column]` for Indicator = Quantity |
| Profit | Line | `[Dynamic Line]` for Indicator = Profit |
| Margin | Line | `[Dynamic Line]` for Indicator = Margin |

A (measure, legend item) pair that has **no value in any category** is not drawn. That is how `[Dynamic Column]`
creates no "Profit" column.

## Traditional and dynamic series together

Regular measures can sit next to a dynamic measure in the same visual, for example `[Growth %]` in Line values
together with `[Dynamic Line]`. With a disconnected selector table, a regular measure returns the same values for every
legend item. The visual detects this and draws it **once**, named after the measure, with its settings stored on the
measure as in traditional mode.

The rule is: **a measure becomes one series per legend item only if its values differ between legend items.**
See the limitations below for the edge cases.

## One selected value vs. one evaluation per legend item

This distinction matters:

| | Slicer on `'Metric Selector'[Indicator]` | Indicator in the visual's **Legend** |
|---|---|---|
| Filter context of `[Dynamic Metric]` | the whole visual sees every indicator selected in the slicer | each legend item is evaluated separately, with exactly one Indicator in context |
| `SELECTEDVALUE('Metric Selector'[Indicator])` | returns the indicator only if **exactly one** is selected; otherwise BLANK (or the alternate result) | always returns the current legend item |
| Result | **one** series, or blank if several indicators are selected | **one series per indicator** |

A slicer and the Legend combine. A slicer (or a visual-level filter) on Indicator limits **which** legend items
exist, and each remaining item is still evaluated on its own. Use that to choose the available indicators for a
report page, and use the legend checkboxes below to show or hide them on screen.

## Multi-select legend (local visibility)

* Every series has a checkbox in the legend. All are checked by default.
* Clicking an item checks or unchecks **only that item**. Other items keep their state, and no Ctrl key is needed.
  Several items can be on at the same time.
* **All** checks every item, which also returns the chart to its default state (this acts as Reset). **None** clears
  every item. Both buttons can be switched off with **Legend → Show All / None buttons**. They are not shown on
  dashboard tiles or when there is only one series.
* Hiding an item removes its series and its axis. The scale of every other series stays the same.
* Keyboard: Tab to an item, then Enter or Space toggles it.
* This visibility is **local to the visual**. It does not call Power BI's selection API, so it never filters other
  visuals or changes report filters. Clicking a **column or point** still selects and cross-filters by category, as
  before.
* Local visibility is not saved with the report. Use **Series → Show** to hide a series permanently.

## Per-series settings for dynamic series

The **Series** and **Series ranges & axes** cards list one entry per legend item, for example "Margin (Line)".
Each entry has the full set of settings: Show, colour, line/column styling, data labels, Auto/Manual range, min, max,
include zero, padding, out-of-range handling, scale group, value axis and axis title.

Settings are stored on the **legend item's identity**, not on its position. Re-ordering, adding or removing
indicators keeps every indicator's colour, range and visibility. Default colours come from the report theme, keyed by
the item's name.

Example (manual ranges per dynamic series):

| Series | Type | Range mode | Min | Max |
|---|---|---|---:|---:|
| Sales | Column | Manual | 0 | 500,000,000 |
| Quantity | Column | Manual | 0 | 50,000 |
| Profit | Line | Manual | 0 | 100,000,000 |
| Margin | Line | Manual | 0 | 100 |

## Limitations

| Limitation | Reason | Workaround |
|---|---|---|
| **One Legend field** for both Column values and Line values; there is no separate "Column legend" and "Line legend". | In the SDK's capabilities schema, categorical `values` can be grouped by exactly one role (`group.by` is a single string), and `select` and `group` cannot be combined. | Use one SWITCH measure per well that returns BLANK() for the other well's indicators (see above). |
| If the **same legend item** yields both a column and a line series (one measure in each well, both non-blank for that item), the two series **share one set of settings** (colour, range, …). | Power BI stores per-series formatting on the legend item's identity. | Let each indicator return a value in only one well. |
| A measure whose values are **identical for every legend item** is drawn once (as a regular measure), even if it is a dynamic measure that happens to return equal values. | This is how regular measures next to dynamic ones are recognised. | Rarely relevant; values that are identical give the same picture either way. |
| With **exactly one** legend item, every measure is treated as dynamic and named after that item (e.g. "Margin · Growth %" when there are several). Its settings are then stored on the item, not the measure. | Nothing to compare with only one item. | Use at least two items, or remove the Legend field. |
| Up to **60 legend items** are loaded. | Data reduction (`top 60`) on the legend grouping. | Filter the legend field. |
| A legend item with no value in any category (for a measure) is not drawn and not listed. | Needed so one measure can feed only some indicators. | — |
| Legend visibility is per session, not saved. | See [known-limitations.md](known-limitations.md) #3. | Use **Series → Show**. |
| Storage of per-item settings through the legend item's selector has **not yet been verified in Power BI Desktop**. | No Power BI host is available in this environment. | Desktop checklist items 22–23. |

## Why there is one Legend field

`node_modules/powerbi-visuals-api/schema.capabilities.json` (API 5.11) defines `dataViewMapping.categorical.values`
as **one of** `bind`, `for`, `select` or `group`, and `group.by` as a single data role. A visual therefore receives
measures grouped by at most one field. Several `dataViewMappings` can be declared with conditions, but each data view
still has only one grouping. Two independent legends (columns grouped by one field, lines by another) cannot be
expressed. The SWITCH/BLANK pattern above gives the same result with one field.
