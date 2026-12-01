import powerbi from "powerbi-visuals-api";
import { beforeEach, describe, expect, it } from "vitest";
import capabilities from "../../capabilities.json";
import { Visual } from "../../src/visual";
import { buildTooltip } from "../../src/interactions/tooltip";
import {
    buildDataView, buildDualLegendDataView, buildHierarchyDataView, createFakeHost, updateOptions,
} from "../fixtures/fakes";

let element: HTMLElement;
let visual: Visual;

beforeEach(() => {
    element = document.createElement("div");
    document.body.replaceChildren(element);
    const fake = createFakeHost();
    visual = new Visual({ element, host: fake.host } as unknown as powerbi.extensibility.visual.VisualConstructorOptions);
});

const q = (sel: string) => Array.from(element.querySelectorAll(sel));
const xLabels = () => q("text.msc-x-label").map(e => e.textContent);

describe("Generic Power BI Sorting (independent of specific report fields)", () => {
    it("declares standard default sorting in capabilities.json with zero hardcoded field names", () => {
        const cap = capabilities as { sorting?: unknown };
        expect(cap.sorting).toEqual({ default: {} });
        expect(JSON.stringify(cap)).not.toMatch(/year_month|YearMonthSort|Dates_Dim/i);
    });

    it("daily Date categories: preserves chronological Ascending and Descending order", () => {
        const daysAsc = [new Date(2026, 0, 1), new Date(2026, 0, 2), new Date(2026, 0, 10)];
        const dvAsc = buildDataView(daysAsc, [{ name: "Sales", role: "columnValues", format: "$#,##0", values: [100, 200, 300] }], undefined, "yyyy-MM-dd");
        visual.update(updateOptions(dvAsc, 800, 400));
        expect(xLabels()).toEqual(["2026-01-01", "2026-01-02", "2026-01-10"]);

        const daysDesc = [...daysAsc].reverse();
        const dvDesc = buildDataView(daysDesc, [{ name: "Sales", role: "columnValues", format: "$#,##0", values: [300, 200, 100] }], undefined, "yyyy-MM-dd");
        visual.update(updateOptions(dvDesc, 800, 400));
        expect(xLabels()).toEqual(["2026-01-10", "2026-01-02", "2026-01-01"]);
    });

    it("Year-Month & Sort-by-Column: preserves semantic model sort order (e.g. 1404/02 before 1404/10)", () => {
        const ym = ["1404/01", "1404/02", "1404/10", "1404/11"];
        const dv = buildDataView(ym, [{ name: "Sales", role: "columnValues", values: [10, 20, 30, 40] }]);
        visual.update(updateOptions(dv, 800, 400));
        expect(xLabels()).toEqual(["1404/01", "1404/02", "1404/10", "1404/11"]);
    });

    it("Date hierarchy & Drill levels: preserves level-appropriate sort across Drill Down and Drill Up", () => {
        const dvYear = buildHierarchyDataView([{ name: "Year", values: ["2024", "2025", "2026"] }], ["Sales"], ["Margin"], [
            { name: "Dynamic Column", role: "columnValues", byMember: { Sales: [80, 100, 120] } },
            { name: "Dynamic Line", role: "lineValues", byMember: { Margin: [0.15, 0.18, 0.21] } },
        ]);
        visual.update(updateOptions(dvYear, 900, 420));
        expect(xLabels()).toEqual(["2024", "2025", "2026"]);

        const dvExpand = buildHierarchyDataView(
            [{ name: "Year", values: ["2026", "2026", "2025", "2025"] }, { name: "Quarter", values: ["Q2", "Q1", "Q2", "Q1"] }],
            ["Sales"], ["Margin"],
            [
                { name: "Dynamic Column", role: "columnValues", byMember: { Sales: [130, 110, 105, 95] } },
                { name: "Dynamic Line", role: "lineValues", byMember: { Margin: [0.22, 0.20, 0.19, 0.17] } },
            ],
        );
        visual.update(updateOptions(dvExpand, 900, 420));
        expect(xLabels()).toEqual(["2026 · Q2", "2026 · Q1", "2025 · Q2", "2025 · Q1"]);
    });

    it("Text categories (Store Name / Product Name) & Numeric categories", () => {
        const stores = ["Store Alpha", "Store Beta", "Store Gamma"];
        visual.update(updateOptions(buildDataView(stores, [{ name: "Sales", role: "columnValues", values: [10, 20, 30] }]), 800, 400));
        expect(xLabels()).toEqual(stores);

        const nums = [10, 20, 100];
        visual.update(updateOptions(buildDataView(nums, [{ name: "Sales", role: "columnValues", values: [5, 15, 25] }]), 800, 400));
        expect(xLabels()).toEqual(["10", "20", "100"]);
    });

    it("Sort by Column Measure or Line Measure with multiple series and two independent Legends keeps labels & tooltips aligned", () => {
        const dv = buildDualLegendDataView(
            ["Store C", "Store A", "Store B"],
            ["Sales", "Quantity"],
            ["Profit Margin", "Average Basket"],
            [
                { name: "Dynamic Column", role: "columnValues", byMember: { Sales: [300e6, 150e6, 90e6], Quantity: [3000, 1500, 900] }, formatByMember: { Sales: "$#,##0", Quantity: "#,##0" } },
                { name: "Dynamic Line", role: "lineValues", byMember: { "Profit Margin": [0.25, 0.18, 0.12], "Average Basket": [1.5e6, 1.2e6, 0.9e6] }, formatByMember: { "Profit Margin": "0.00%", "Average Basket": "$#,##0.00" } },
            ],
        );
        visual.update(updateOptions(dv, 1000, 450));
        expect(xLabels()).toEqual(["Store C", "Store A", "Store B"]);
        expect(q("text.msc-label[data-key='column|Measures.DynamicColumn|m:Sales']").map(e => e.textContent))
            .toEqual(["$300M", "$150M", "$90M"]);

        const tip = buildTooltip({
            model: (visual as unknown as { model: never }).model,
            visibleSeries: (visual as unknown as { visible: never }).visible,
            scales: (visual as unknown as { scales: never }).scales,
            locale: "en-US",
        }, 0);
        expect(tip[0].header).toBe("Store C");
        expect(tip[0].value).toBe("$300,000,000");

        // Changing Category field to a completely new dimension works immediately with zero stale sort artifacts
        visual.update(updateOptions(buildDataView(["Beverages", "Dairy"], [{ name: "Sales", role: "columnValues", values: [50, 80] }]), 800, 400));
        expect(xLabels()).toEqual(["Beverages", "Dairy"]);
    });
});
