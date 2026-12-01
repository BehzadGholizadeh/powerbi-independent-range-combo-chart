import powerbi from "powerbi-visuals-api";
import { beforeEach, describe, expect, it } from "vitest";
import capabilities from "../../capabilities.json";
import { Visual } from "../../src/visual";
import { buildTooltip } from "../../src/interactions/tooltip";
import {
    buildDataView, buildHierarchyDataView, createFakeHost, seriesObjects, updateOptions,
} from "../fixtures/fakes";

let element: HTMLElement;
let visual: Visual;
let fake: ReturnType<typeof createFakeHost>;

beforeEach(() => {
    element = document.createElement("div");
    document.body.replaceChildren(element);
    fake = createFakeHost();
    visual = new Visual({ element, host: fake.host } as unknown as powerbi.extensibility.visual.VisualConstructorOptions);
});

const q = (sel: string) => Array.from(element.querySelectorAll(sel));
const xLabels = () => q("text.msc-x-label").map(e => e.textContent);
const clickLegend = (key: string) => element.querySelector(`g.msc-legend-item[data-key="${key}"]`)!
    .dispatchEvent(new MouseEvent("click", { bubbles: true }));

function renderDualLevel(
    levels: { name: string; values: powerbi.PrimitiveValue[] }[],
    sales: (number | null)[],
    qty: (number | null)[],
    margin: (number | null)[],
    basket: (number | null)[],
    extraOpts: Parameters<typeof buildHierarchyDataView>[4] = {},
) {
    const dv = buildHierarchyDataView(levels, ["Sales", "Quantity"], ["Profit Margin", "Average Basket"], [
        {
            name: "Dynamic Column",
            role: "columnValues",
            byMember: { Sales: sales, Quantity: qty },
            formatByMember: { Sales: "$#,##0", Quantity: "#,##0" },
        },
        {
            name: "Dynamic Line",
            role: "lineValues",
            byMember: { "Profit Margin": margin, "Average Basket": basket },
            formatByMember: { "Profit Margin": "0.00%", "Average Basket": "$#,##0.00" },
        },
    ], extraOpts);
    visual.update(updateOptions(dv, 1100, 460));
}

describe("capabilities drilldown configuration", () => {
    it("enables native Power BI drilldown exclusively on the category role (never on legends)", () => {
        expect((capabilities as { drilldown?: { roles: string[] } }).drilldown).toEqual({ roles: ["category"] });
    });
});

describe("hierarchical drill-down and drill-up across dimensions", () => {
    it("supports Date hierarchy: Year → Quarter → Month → Day and Drill Up back to Year", () => {
        // Year
        renderDualLevel([{ name: "Year", values: ["2025", "2026"] }], [100e6, 125e6], [10000, 12500], [0.18, 0.21], [1.1e6, 1.25e6]);
        expect(xLabels()).toEqual(["2025", "2026"]);

        // Drill down on 2026 → Quarter
        renderDualLevel([{ name: "Quarter", values: ["Q1", "Q2", "Q3", "Q4"] }], [28e6, 31e6, 32e6, 34e6], [2800, 3100, 3200, 3400], [0.19, 0.20, 0.21, 0.23], [1.15e6, 1.2e6, 1.25e6, 1.3e6]);
        expect(xLabels()).toEqual(["Q1", "Q2", "Q3", "Q4"]);

        // Month (deepening)
        renderDualLevel([{ name: "Month", values: ["Jan", "Feb", "Mar"] }], [9e6, 9.5e6, 9.5e6], [900, 950, 950], [0.18, 0.19, 0.20], [1.1e6, 1.15e6, 1.2e6]);
        expect(xLabels()).toEqual(["Jan", "Feb", "Mar"]);

        // Day (deepest available level)
        renderDualLevel([{ name: "Day", values: ["01", "02", "03"] }], [300e3, 320e3, 310e3], [30, 32, 31], [0.17, 0.18, 0.19], [1.05e6, 1.1e6, 1.08e6]);
        expect(xLabels()).toEqual(["01", "02", "03"]);

        // Drill Up back to Year
        renderDualLevel([{ name: "Year", values: ["2025", "2026"] }], [100e6, 125e6], [10000, 12500], [0.18, 0.21], [1.1e6, 1.25e6]);
        expect(xLabels()).toEqual(["2025", "2026"]);
    });

    it("supports Store hierarchy (Region → City → Store) and Product hierarchy (Category → Subcategory → Product)", () => {
        renderDualLevel([{ name: "Region", values: ["North", "South"] }], [80e6, 70e6], [8000, 7000], [0.19, 0.17], [1.2e6, 1.1e6]);
        expect(xLabels()).toEqual(["North", "South"]);
        renderDualLevel([{ name: "City", values: ["Tehran", "Shiraz", "Mashhad"] }], [40e6, 22e6, 18e6], [4000, 2200, 1800], [0.20, 0.18, 0.17], [1.3e6, 1.15e6, 1.1e6]);
        expect(xLabels()).toEqual(["Tehran", "Shiraz", "Mashhad"]);
        renderDualLevel([{ name: "Store", values: ["Store 01", "Store 02"] }], [21e6, 19e6], [2100, 1900], [0.21, 0.19], [1.35e6, 1.25e6]);
        expect(xLabels()).toEqual(["Store 01", "Store 02"]);

        renderDualLevel([{ name: "Category", values: ["Dairy", "Beverages"] }], [60e6, 55e6], [6000, 5500], [0.16, 0.22], [900e3, 1.1e6]);
        expect(xLabels()).toEqual(["Dairy", "Beverages"]);
        renderDualLevel([{ name: "Subcategory", values: ["Yogurt", "Milk"] }], [32e6, 28e6], [3200, 2800], [0.17, 0.15], [950e3, 850e3]);
        expect(xLabels()).toEqual(["Yogurt", "Milk"]);
        renderDualLevel([{ name: "Product", values: ["Greek Yogurt 500g", "Plain Yogurt 1kg"] }], [18e6, 14e6], [1800, 1400], [0.18, 0.16], [980e3, 920e3]);
        expect(xLabels()).toEqual(["Greek Yogurt 500g", "Plain Yogurt 1kg"]);
    });

    it("supports Expand All down one level while preserving parent context and chained selection identities", () => {
        renderDualLevel(
            [
                { name: "Year", values: ["2025", "2025", "2026", "2026"] },
                { name: "Quarter", values: ["Q1", "Q2", "Q1", "Q2"] },
            ],
            [50e6, 55e6, 60e6, 65e6],
            [5000, 5500, 6000, 6500],
            [0.18, 0.19, 0.21, 0.22],
            [1.1e6, 1.15e6, 1.25e6, 1.3e6],
        );
        expect(xLabels()).toEqual(["2025 · Q1", "2025 · Q2", "2026 · Q1", "2026 · Q2"]);
        expect(q("g.msc-col-series").length).toBe(2);
        expect(q("g.msc-line-series").length).toBe(2);

        // Clicking a category sends selectionManager.select with the chained hierarchy identity
        const overlay = element.querySelector("rect.msc-overlay")!;
        overlay.getBoundingClientRect = () => ({ left: 0, top: 0, width: 900, height: 350, right: 900, bottom: 350, x: 0, y: 0, toJSON: () => ({}) });
        overlay.dispatchEvent(new MouseEvent("click", { clientX: 100, clientY: 150, bubbles: true }));
        expect(fake.selectionManager.select).toHaveBeenCalledTimes(1);

        // Tooltip shows full parent · child context and formatted values
        const tip = buildTooltip({
            model: (visual as unknown as { model: never }).model,
            visibleSeries: (visual as unknown as { visible: never }).visible,
            scales: (visual as unknown as { scales: never }).scales,
            locale: "en-US",
        }, 2);
        expect(tip[0].header).toBe("2026 · Q1");
        expect(tip.map(t => [t.displayName, t.value])).toEqual([
            ["Sales", "$60,000,000"],
            ["Quantity", "6,000"],
            ["Profit Margin", "21.00%"],
            ["Average Basket", "$1,250,000.00"],
        ]);
    });

    it("handles blank or missing category values in hierarchy levels cleanly", () => {
        renderDualLevel(
            [
                { name: "Region", values: ["North", null] },
                { name: "City", values: ["Tehran", "Unknown"] },
            ],
            [40e6, 12e6], [4000, 1200], [0.20, 0.14], [1.2e6, 800e3],
        );
        expect(xLabels()).toEqual(["North · Tehran", "(Blank) · Unknown"]);
    });
});

describe("preservation of Legends, Scales, Ranges, Data Labels, and Traditional mode during Drill", () => {
    it("preserves both independent Legend visibility states across drill levels", () => {
        renderDualLevel([{ name: "Year", values: ["2025", "2026"] }], [100e6, 125e6], [10000, 12500], [0.18, 0.21], [1.1e6, 1.25e6]);
        clickLegend("column|Measures.DynamicColumn|m:Quantity");
        clickLegend("line|Measures.DynamicLine|m:Profit Margin");
        expect(q("g.msc-col-series").map(g => g.getAttribute("data-key"))).toEqual(["column|Measures.DynamicColumn|m:Sales"]);
        expect(q("g.msc-line-series").map(g => g.getAttribute("data-key"))).toEqual(["line|Measures.DynamicLine|m:Average Basket"]);

        // Drill down to Quarter — hidden legend selections stay intact!
        renderDualLevel([{ name: "Quarter", values: ["Q1", "Q2"] }], [60e6, 65e6], [6000, 6500], [0.20, 0.22], [1.2e6, 1.3e6]);
        expect(q("g.msc-col-series").map(g => g.getAttribute("data-key"))).toEqual(["column|Measures.DynamicColumn|m:Sales"]);
        expect(q("g.msc-line-series").map(g => g.getAttribute("data-key"))).toEqual(["line|Measures.DynamicLine|m:Average Basket"]);
    });

    it("recalculates Auto ranges for active level while keeping Manual ranges unchanged, and preserves Data Labels", () => {
        const lineMemberObjects = { "Profit Margin": seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 1 }) };
        renderDualLevel(
            [{ name: "Year", values: ["2025", "2026"] }],
            [100e6, 125e6], [10000, 12500], [0.18, 0.21], [1.1e6, 1.25e6],
            { lineMemberObjects },
        );
        const scalesBefore = (visual as unknown as { scales: Map<string, { domain: [number, number] }> }).scales;
        expect(scalesBefore.get("line|Measures.DynamicLine|m:Profit Margin")!.domain).toEqual([0, 1]);

        // Drill down to Quarter with smaller Sales (28M-34M)
        renderDualLevel(
            [{ name: "Quarter", values: ["Q1", "Q2"] }],
            [28e6, 34e6], [2800, 3400], [0.19, 0.22], [1.15e6, 1.25e6],
            { lineMemberObjects },
        );
        const scalesAfter = (visual as unknown as { scales: Map<string, { domain: [number, number] }> }).scales;
        expect(scalesAfter.get("column|Measures.DynamicColumn|m:Sales")!.domain[1]).toBeLessThan(60e6);
        expect(scalesAfter.get("line|Measures.DynamicLine|m:Profit Margin")!.domain).toEqual([0, 1]);
        expect(q("text.msc-label").some(e => e.textContent === "$28M")).toBe(true);
        expect(q("text.msc-label").some(e => e.textContent === "19.00%")).toBe(true);
    });

    it("works with traditional multiple Column & Line measures across Expand All hierarchy", () => {
        const dv = buildDataView(
            ["2025 · Q1", "2025 · Q2", "2026 · Q1", "2026 · Q2"],
            [
                { name: "Sales", role: "columnValues", format: "$#,##0", values: [50e6, 55e6, 60e6, 65e6] },
                { name: "Qty", role: "columnValues", format: "#,##0", values: [5000, 5500, 6000, 6500] },
                { name: "Margin", role: "lineValues", format: "0.00%", values: [0.18, 0.19, 0.21, 0.22] },
                { name: "Basket", role: "lineValues", format: "$#,##0.00", values: [1.1e6, 1.15e6, 1.25e6, 1.3e6] },
            ],
        );
        visual.update(updateOptions(dv, 1000, 450));
        expect(q("g.msc-col-series").length).toBe(2);
        expect(q("g.msc-line-series").length).toBe(2);
        expect(xLabels()).toEqual(["2025 · Q1", "2025 · Q2", "2026 · Q1", "2026 · Q2"]);
    });
});
