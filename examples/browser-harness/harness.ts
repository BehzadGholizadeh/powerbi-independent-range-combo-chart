/*
 * Visual smoke-test harness: renders the real Visual class in a browser with a minimal fake host.
 * Build:  npm run harness   → open http://127.0.0.1:5178
 */
import powerbi from "powerbi-visuals-api";
import { Visual } from "../../src/visual";
import { buildDataView, buildDualLegendDataView, buildHierarchyDataView, MONTHS, MeasureSpec, pick, sampleMeasures, seriesObjects } from "../../tests/fixtures/dataBuilders";

const PALETTE = ["#118DFF", "#12239E", "#E66C37", "#6B007B", "#E044A7", "#744EC2", "#D9B300", "#D64550"];

class Id {
    constructor(public key: string) {}
    equals(o: Id) { return o && o.key === this.key; }
    getSelector() { return this.key.startsWith("series:") ? { data: [{ key: this.key }] } : {}; }
}

function host(log: HTMLElement, box?: HTMLElement): powerbi.extensibility.visual.IVisualHost {
    const colors = new Map<string, string>();
    let selected: Id[] = [];
    const tip = document.createElement("div");
    tip.className = "tip";
    document.body.appendChild(tip);
    return {
        locale: "en-US",
        hostCapabilities: { allowInteractions: true },
        createSelectionIdBuilder: () => {
            let key = "all";
            const b = {
                withCategory: (_c: unknown, i: number) => { key = `cat:${i}`; return b; },
                withSeries: (_v: unknown, g: { name?: unknown }) => { key = `series:${String(g?.name)}`; return b; },
                createSelectionId: () => new Id(key),
            };
            return b;
        },
        createSelectionManager: () => ({
            select: (id: Id, multi: boolean) => {
                selected = multi ? (selected.some(s => s.equals(id)) ? selected.filter(s => !s.equals(id)) : [...selected, id]) : (selected.length === 1 && selected[0].equals(id) ? [] : [id]);
                log.textContent = `selected: ${selected.map(s => s.key).join(", ") || "(none)"}`;
                return Promise.resolve(selected);
            },
            clear: () => { selected = []; log.textContent = "selected: (none)"; return Promise.resolve(); },
            getSelectionIds: () => selected,
            registerOnSelectCallback: () => undefined,
            showContextMenu: () => Promise.resolve(),
        }),
        colorPalette: {
            isHighContrast: false,
            foreground: { value: "#000" },
            getColor: (k: string) => {
                if (!colors.has(k)) colors.set(k, PALETTE[colors.size % PALETTE.length]);
                return { value: colors.get(k) };
            },
        },
        tooltipService: {
            enabled: () => true,
            show: (o: powerbi.extensibility.TooltipShowOptions) => {
                const r = box ? box.getBoundingClientRect() : { left: 0, top: 0 };
                tip.style.display = "block";
                tip.style.position = "fixed";
                tip.style.left = `${r.left + o.coordinates[0] + 14}px`;
                tip.style.top = `${r.top + o.coordinates[1] + 14}px`;
                tip.innerText = [o.dataItems![0]?.header, ...o.dataItems!.map(d => `${d.displayName}: ${d.value}`)].join("\n");
            },
            move: () => undefined,
            hide: () => { tip.style.display = "none"; },
        },
        eventService: { renderingStarted: () => undefined, renderingFinished: () => undefined, renderingFailed: () => undefined },
    } as unknown as powerbi.extensibility.visual.IVisualHost;
}

function mount(title: string, measures: MeasureSpec[] | powerbi.DataView, cats: powerbi.PrimitiveValue[], w: number, h: number, objects?: powerbi.DataViewObjects) {
    const wrap = document.createElement("section");
    const t = document.createElement("h3");
    t.textContent = title;
    const el = document.createElement("div");
    el.style.cssText = `width:${w}px;height:${h}px;position:relative;border:1px solid #ddd;background:#fff`;
    const log = document.createElement("small");
    wrap.append(t, el, log);
    document.getElementById("root")!.appendChild(wrap);
    const v = new Visual({ element: el, host: host(log, el) } as unknown as powerbi.extensibility.visual.VisualConstructorOptions);
    v.update({ viewport: { width: w, height: h }, dataViews: [Array.isArray(measures) ? buildDataView(cats, measures, objects) : measures], type: 2 } as unknown as powerbi.extensibility.visual.VisualUpdateOptions);
}

// 1. The five metrics from the spec, all auto
mount("1 · Five series, very different magnitudes (all Auto)", sampleMeasures(), MONTHS, 1100, 460);

// 2. Manual ranges from the spec table + an out-of-range value
const m2 = sampleMeasures().slice(0, 4);
m2[0].objects = seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 500000000 });
m2[1].objects = seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 50000, showAxis: true });
m2[2].objects = seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 20, showLabels: true });
m2[3].objects = seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 2000000, lineStyle: "dashed" });
mount("2 · Manual ranges (Profit Margin max = 20 → values above are clipped ▲)", m2, MONTHS, 1100, 460);

// 3. Negative values, blanks, data labels
mount("3 · Negative values, blanks, labels", [
    { name: "Net Profit", role: "columnValues", format: "#,0", values: [120, -40, 80, null, 150, -90, 60, 30, -10, 100, 140, 70], objects: seriesObjects({ showLabels: true }) },
    { name: "Growth %", role: "lineValues", format: "0.0%", values: [0.05, -0.02, 0.03, 0.04, null, -0.06, 0.01, 0.02, 0.0, 0.07, 0.08, 0.03], objects: seriesObjects({ showLabels: true }) },
], MONTHS, 800, 360);

// 4. Small tile
mount("4 · Small tile (outer axes dropped)", sampleMeasures(), MONTHS, 340, 240);

// 5. Minimal: every axis, gridline and the legend hidden – series keep their independent scales
mount("5 · Minimal: all axes and gridlines hidden", sampleMeasures(), MONTHS, 800, 300, {
    columnAxis: { show: false }, lineAxis: { show: false }, categoryAxis: { show: false }, gridlines: { show: false },
});

// 6. Standard-style axis formatting
const m6 = sampleMeasures().slice(0, 3);
m6[0].objects = seriesObjects({ axisTitle: "Revenue" });
m6[1].objects = seriesObjects({ showAxis: false });
mount("6 · Axis formatting: neutral colours, no column ticks, X title, vertical labels, dashed gridlines", m6, MONTHS, 800, 380, {
    columnAxis: { useSeriesColor: false, showTicks: false, density: "high" },
    lineAxis: { showLine: false, titleFontSize: 11 },
    categoryAxis: { showTitle: true, rotation: "90", showTicks: true },
    gridlines: { style: "dashed", thickness: 1 },
});

// 7. Two Independent Dynamic Legends:
//    Column Legend = Sales, Quantity, Orders; Line Legend = Profit, Margin, Average Basket.
const orders7 = MONTHS.map((_, i) => 120 + i * 25);
mount("7 · Two Independent Legends: Column Legend (Sales, Quantity, Orders) + Line Legend (Profit, Margin, Average Basket)",
    buildDualLegendDataView(MONTHS, ["Sales", "Quantity", "Orders"], ["Profit", "Margin", "Average Basket"], [
        { name: "Dynamic Column", role: "columnValues", format: "#,0", byMember: { ...pick(["Sales", "Quantity"]), Orders: orders7 } },
        { name: "Dynamic Line", role: "lineValues", format: "#,0.0", byMember: pick(["Profit", "Margin", "Average Basket"]) },
    ], {
        columnLegendName: "Column Legend",
        lineLegendName: "Line Legend",
        lineMemberObjects: { Margin: seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 100, axisTitle: "Margin %" }) },
    }),
    MONTHS, 1100, 480);

// 8. Complete Number Formatting & Data Labels (Section 4 & 14 reproducible scenario):
const m8Months = ["January", "February", "March", "April"];
mount("8 · Number Formatting, Dynamic Format Strings & Data Labels (January–April)",
    buildDualLegendDataView(
        m8Months,
        ["Sales", "Quantity"],
        ["Profit Margin", "Average Basket"],
        [
            {
                name: "Dynamic Column",
                role: "columnValues",
                byMember: {
                    Sales: [125000000, 145000000, 110000000, 160000000],
                    Quantity: [12500, 14000, 11200, 15500],
                },
                formatByMember: { Sales: "$#,##0", Quantity: "#,##0" },
            },
            {
                name: "Dynamic Line",
                role: "lineValues",
                byMember: {
                    "Profit Margin": [0.1875, 0.215, 0.1625, 0.238],
                    "Average Basket": [1250000.5, 1350000.75, 1150000.25, 1450000.9],
                },
                formatByMember: { "Profit Margin": "0.00%", "Average Basket": "$#,##0.00" },
            },
        ],
        {
            columnLegendName: "Column Legend",
            lineLegendName: "Line Legend",
            globalObjects: {
                columnDataLabels: { show: true, position: "outsideEnd", displayUnits: "0", fontSize: 9, bold: true },
                lineDataLabels: { show: true, position: "auto", displayUnits: "0", fontSize: 9, showBackground: true },
                columnAxis: { displayUnits: "0" },
                lineAxis: { displayUnits: "0" },
            },
        },
    ),
    m8Months, 1100, 480);

// 9. Hierarchical Expand All (Year · Quarter) + Two Independent Legends + Data Labels
mount("9 · Hierarchy Expand All (Year · Quarter) + Two Independent Legends + Data Labels",
    buildHierarchyDataView(
        [
            { name: "Year", values: ["2025", "2025", "2025", "2025", "2026", "2026", "2026", "2026"] },
            { name: "Quarter", values: ["Q1", "Q2", "Q3", "Q4", "Q1", "Q2", "Q3", "Q4"] },
        ],
        ["Sales", "Quantity"],
        ["Profit Margin", "Average Basket"],
        [
            {
                name: "Dynamic Column",
                role: "columnValues",
                byMember: {
                    Sales: [95e6, 105e6, 102e6, 118e6, 115e6, 128e6, 122e6, 145e6],
                    Quantity: [9500, 10500, 10100, 11900, 11400, 12700, 12100, 14400],
                },
                formatByMember: { Sales: "$#,##0", Quantity: "#,##0" },
            },
            {
                name: "Dynamic Line",
                role: "lineValues",
                byMember: {
                    "Profit Margin": [0.165, 0.178, 0.172, 0.195, 0.188, 0.205, 0.198, 0.228],
                    "Average Basket": [1.05e6, 1.12e6, 1.09e6, 1.21e6, 1.18e6, 1.26e6, 1.22e6, 1.38e6],
                },
                formatByMember: { "Profit Margin": "0.00%", "Average Basket": "$#,##0.00" },
            },
        ],
        {
            columnLegendName: "Column Legend",
            lineLegendName: "Line Legend",
            globalObjects: {
                columnDataLabels: { show: true, position: "outsideEnd", displayUnits: "0", fontSize: 9, bold: true },
                lineDataLabels: { show: true, position: "auto", displayUnits: "0", fontSize: 9, showBackground: true },
                categoryAxis: { showTitle: true },
            },
        },
    ),
    [], 1100, 480);

// 10. Global & Bulk Axis Visibility Controls (Show All Axes = off, Show All Column Axes = off, Show All Line Axes = off)
const m10 = sampleMeasures().slice(0, 4);
mount("10a · Global Show All Axes = OFF (all axes hidden, gridlines kept on, series scales intact)", m10, MONTHS, 760, 320, {
    axesVisibility: { showAllAxes: false },
    gridlines: { show: true },
});
mount("10b · Bulk Show All Column Axes = OFF (Line axes remain visible)", m10, MONTHS, 760, 320, {
    columnAxis: { show: false },
});
mount("10c · Bulk Show All Line Axes = OFF (Column axes remain visible)", m10, MONTHS, 760, 320, {
    lineAxis: { show: false },
});

// 11a. External Store Cross-Highlighting (Store A out of 3 stores, all 12 months preserved)
const storeASales = [12e6, 15e6, 11e6, 14e6, 10e6, 18e6, 16e6, 13e6, 14e6, 15e6, 17e6, 19e6];
const totalSales11 = MONTHS.map((_, i) => storeASales[i] * 3);
const marginAll11 = [0.18, 0.19, 0.17, 0.20, 0.16, 0.22, 0.21, 0.18, 0.19, 0.20, 0.22, 0.23];
const marginA11 = [0.24, 0.25, 0.22, 0.26, 0.21, 0.28, 0.27, 0.23, 0.24, 0.25, 0.27, 0.29];
mount("11a · External Store Filter / Cross-Highlight (Store A selected, all 12 months preserved)", [
    { name: "Sales", role: "columnValues", format: "$#,##0", values: totalSales11, highlights: storeASales },
    { name: "Profit Margin", role: "lineValues", format: "0.00%", values: marginAll11, highlights: marginA11 },
], MONTHS, 950, 380);

// 11b. Sorted by Sales Descending (Two Independent Legends + Data Labels)
mount("11b · Sorted by Sales Descending (Apr → Feb → Jan → Mar)",
    buildDualLegendDataView(
        ["April", "February", "January", "March"],
        ["Sales", "Quantity"],
        ["Profit Margin", "Average Basket"],
        [
            { name: "Dynamic Column", role: "columnValues", byMember: { Sales: [160e6, 145e6, 125e6, 110e6], Quantity: [15500, 14000, 12500, 11200] }, formatByMember: { Sales: "$#,##0", Quantity: "#,##0" } },
            { name: "Dynamic Line", role: "lineValues", byMember: { "Profit Margin": [0.238, 0.215, 0.1875, 0.1625], "Average Basket": [1.45e6, 1.35e6, 1.25e6, 1.15e6] }, formatByMember: { "Profit Margin": "0.00%", "Average Basket": "$#,##0.00" } },
        ],
        { columnLegendName: "Column Legend", lineLegendName: "Line Legend" },
    ),
    [], 950, 420);

// 12a & 12b. Configurable Scale Grouping: Shared by Type & Unified Scale
const sgMeasures = [
    { name: "Revenue", role: "columnValues" as const, format: "$#,##0", values: [200, 450, 320, 600] },
    { name: "Target", role: "columnValues" as const, format: "$#,##0", values: [250, 400, 350, 550] },
    { name: "Actual Cost", role: "lineValues" as const, format: "$#,##0", values: [180, 390, 300, 500] },
    { name: "Budget", role: "lineValues" as const, format: "$#,##0", values: [220, 410, 340, 520] },
];
mount("12a · Scale Grouping: Shared by Type (Columns share left axis, Lines share right axis)", sgMeasures, ["Q1", "Q2", "Q3", "Q4"], 850, 340, {
    scaleGrouping: { mode: "sharedByType" },
});
mount("12b · Scale Grouping: Unified Scale (Columns & Lines share exact same domain)", sgMeasures, ["Q1", "Q2", "Q3", "Q4"], 850, 340, {
    scaleGrouping: { mode: "unified" },
});
