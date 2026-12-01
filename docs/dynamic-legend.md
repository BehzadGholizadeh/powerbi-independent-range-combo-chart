# Dynamic series with two independent Legends (`Column legend` & `Line legend`)

> **Status:** implemented and covered by automated tests (fake Power BI host).
> **Not yet validated in Power BI Desktop.** See checklist items 18–26 in [test-report.md](test-report.md).

The visual exposes **two completely independent Legend field wells** and **two separate interactive Legend panels**:

1. **X-axis (Category)**
2. **Column values**
3. **Column legend** — splits only Column values into independent Column series
4. **Line values**
5. **Line legend** — splits only Line values into independent Line series

Each legend item becomes its own Column or Line series, with its own scale, range, colour and formatting. Both work alongside the traditional "one measure = one series" mode, and either legend can be used alone or both together.

## How it works

Power BI evaluates each measure in its legend's filter context. The visual does not read, parse or recreate any DAX.

- **Column legend** controls **only** Column series.
- **Line legend** controls **only** Line series.
- Both can use separate, disconnected selector tables with completely different categories.

```
X-axis        Month
Column values [Dynamic Column Metric]
Column legend 'Column Metric Selector'[Indicator]   ← Sales, Quantity, Orders
Line values   [Dynamic Line Metric]
Line legend   'Line Metric Selector'[Indicator]     ← Profit, Margin, Average Basket
              ⇒ 3 Column series + 3 Line series = 6 independent series, 2 separate Legend panels
```

## Example: two disconnected selector tables + SWITCH measures

1. Create two disconnected selector tables (**Modeling → New table**):

   ```dax
   Column Metric Selector =
   DATATABLE ( "Indicator", STRING, { { "Sales" }, { "Quantity" }, { "Orders" } } )

   Line Metric Selector =
   DATATABLE ( "Indicator", STRING, { { "Profit" }, { "Margin" }, { "Average Basket" } } )
   ```

2. Create one dynamic measure per well:

   ```dax
   Dynamic Column Metric =
   SWITCH (
       SELECTEDVALUE ( 'Column Metric Selector'[Indicator] ),
       "Sales",    [Sales Amount],
       "Quantity", [Sales Quantity],
       "Orders",   [Order Count],
       BLANK ()
   )

   Dynamic Line Metric =
   SWITCH (
       SELECTEDVALUE ( 'Line Metric Selector'[Indicator] ),
       "Profit",         [Profit Amount],
       "Margin",         [Profit Margin],
       "Average Basket", [Average Basket Value],
       BLANK ()
   )
   ```

3. Bind **X-axis** = Month, **Column values** = `[Dynamic Column Metric]`, **Column legend** = `'Column Metric Selector'[Indicator]`, **Line values** = `[Dynamic Line Metric]`, **Line legend** = `'Line Metric Selector'[Indicator]`.

Each indicator becomes its own series with its own scale and its own entry in the **Series** and **Series ranges & axes** cards.

## Two separate interactive Legend panels

- **Column Legend panel**: checkboxes + its own **All** / **None** buttons. Toggling an item, **All**, or **None** affects **only** Column series.
- **Line Legend panel**: checkboxes + its own **All** / **None** buttons. Toggling an item, **All**, or **None** affects **only** Line series.
- **Independent visibility**: hiding **Sales** never hides **Profit**; clicking **All** in Column Legend never changes Line Legend; clicking **None** in Line Legend never changes Column Legend.
- **Local only**: legend interactions never call the Power BI selection manager and never cross-filter other visuals.
- **Format pane controls**: in the **Legend** card, **Show column legend** and **Show line legend** can independently show or hide each panel.

## Technical architecture (DataView mapping)

`schema.capabilities.json` (API 5.11) allows `categorical.values.group.by` to reference one role. To support two genuinely independent grouping roles simultaneously without concatenating fields or producing Cartesian series duplication, `capabilities.json` defines four mutually exclusive `dataViewMappings` using `conditions`:

1. **Both `columnLegend` and `lineLegend` populated**: `categories.select` binds `[category, columnLegend]` and `values.group.by` groups by `lineLegend`. `dataTransform.ts` deduplicates `category` rows, splits `columnValues` strictly by `columnLegend` (collapsing across `lineLegend` groups), and splits `lineValues` strictly by `lineLegend` (collapsing across `columnLegend` rows).
2. **Only `columnLegend` populated**: `values.group.by: "columnLegend"` splits `columnValues` only; any traditional `lineValues` measures are collapsed and drawn once.
3. **Only `lineLegend` populated**: `values.group.by: "lineLegend"` splits `lineValues` only; any traditional `columnValues` measures are collapsed and drawn once.
4. **Neither legend populated**: ungrouped traditional multi-measure mode.

## Known limitations

- **Data reduction**: `columnLegend` × `category` is subject to the `5000` category-row cap when both legends are populated; `lineLegend` is capped at `60` items (and `columnLegend` at `60` when used alone).
- **Per-item settings persistence**: stored via `withCategory` (for `columnLegend` when both legends are active) and `withSeries` (when grouped). Format-pane persistence in Power BI Desktop is pending Desktop validation (checklist items 22–23).
- **Session-only legend visibility**: checkbox state is local to the visual session and is not written back to report bookmarks.
