import powerbi from "powerbi-visuals-api";
import { beforeEach, describe, expect, it } from "vitest";
import capabilities from "../../capabilities.json";
import { Visual } from "../../src/visual";
import { buildTooltip } from "../../src/interactions/tooltip";
import {
    buildDataView, buildDualLegendDataView, buildHierarchyDataView, createFakeHost, MONTHS, updateOptions,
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

describe("1. External Filtering & Cross-Highlighting (3 stores × 12 months)", () => {
    const storeA = [12e6, 15e6, 11e6, 14e6, 10e6, 18e6, 16e6, 13e6, 14e6, 15e6, 17e6, 19e6];
    const storeB = [20e6, 22e6, 19e6, 24e6, 18e6, 26e6, 25e6, 21e6, 22e6, 24e6, 27e6, 28e6];
    const storeC = [8e6, 10e6, 9e6, 11e6, 7e6, 12e6, 11e6, 9e6, 10e6, 11e6, 12e6, 13e6];
    const totalSales = MONTHS.map((_, i) => storeA[i] + storeB[i] + storeC[i]);

    const marginAll = [0.18, 0.19, 0.17, 0.20, 0.16, 0.22, 0.21, 0.18, 0.19, 0.20, 0.22, 0.23];
    const marginA = [0.21, 0.22, 0.19, 0.21, 0.17, 0.22, 0.20, 0.19, 0.20, 0.21, 0.22, 0.21];

    it("cross-highlighting from an external Store table filters Column bars, Line path, and Data Labels while keeping all 12 months", () => {
        const dv = buildDataView(MONTHS, [
            { name: "Sales", role: "columnValues", format: "$#,##0", values: totalSales, highlights: storeA },
            { name: "Margin", role: "lineValues", format: "0.00%", values: marginAll, highlights: marginA },
        ]);
        visual.update(updateOptions(dv, 1100, 450));

        // All 12 months preserved
        expect(xLabels()).toEqual(MONTHS);
        // Highlighted column bars AND highlighted line path rendered
        expect(q("rect.msc-bar-hl").length).toBe(12);
        expect(q("path.msc-line-hl").length).toBe(1);
        expect(q("circle.msc-marker-hl").length).toBe(12);
        // Data labels show Store A's highlighted values, NOT the 3-store total
        const colLabels = q("text.msc-label[data-key='column|Sum(Fact.Sales)']").map(e => e.textContent);
        expect(colLabels[0]).toBe("$12M");
        expect(colLabels[0]).not.toBe("$40M");
        const lineLabels = q("text.msc-label[data-key='line|Sum(Fact.Margin)']").map(e => e.textContent);
        expect(lineLabels[0]).toBe("21.00%");
    });

    it("cross-filtering from an external Store table preserves all 12 months (with nulls where a store has no data) without fabricating categories", () => {
        const storeAWithGap: (number | null)[] = [12e6, 15e6, null, 14e6, 10e6, 18e6, 16e6, 13e6, 14e6, 15e6, 17e6, 19e6];
        const dv = buildDualLegendDataView(
            MONTHS,
            ["Sales", "Quantity"],
            ["Margin"],
            [
                {
                    name: "Dynamic Column",
                    role: "columnValues",
                    byMember: {
                        Sales: storeAWithGap,
                        Quantity: [1200, 1500, 1100, 1400, 1000, 1800, 1600, 1300, 1400, 1500, 1700, 1900],
                    },
                    formatByMember: { Sales: "$#,##0", Quantity: "#,##0" },
                },
                {
                    name: "Dynamic Line",
                    role: "lineValues",
                    byMember: { Margin: marginA },
                    formatByMember: { Margin: "0.00%" },
                },
            ],
        );
        visual.update(updateOptions(dv, 1100, 450));
        expect(xLabels()).toEqual(MONTHS);
        // Sales has 11 bars (Mar is null, not fabricated), Quantity has 12 bars
        expect(q("g.msc-col-series[data-key='column|Measures.DynamicColumn|m:Sales'] rect.msc-bar").length).toBe(11);
        expect(q("g.msc-col-series[data-key='column|Measures.DynamicColumn|m:Quantity'] rect.msc-bar").length).toBe(12);
    });
});

describe("2. Standard Power BI Sorting", () => {
    it("declares default sorting in capabilities.json", () => {
        expect((capabilities as { sorting?: unknown }).sorting).toEqual({ default: {} });
    });

    it("preserves sorted category order (descending and by measure) across series, labels, tooltips, identities, and both Legends", () => {
        // Categories pre-sorted by Sales descending by Power BI
        const sortedMonths = ["Apr", "Feb", "Jan", "Mar"];
        const salesSorted = [160e6, 145e6, 125e6, 110e6];
        const qtySorted = [15500, 14000, 12500, 11200];
        const marginSorted = [0.238, 0.215, 0.1875, 0.1625];
        const basketSorted = [1.45e6, 1.35e6, 1.25e6, 1.15e6];

        const dv = buildDualLegendDataView(
            sortedMonths,
            ["Sales", "Quantity"],
            ["Profit Margin", "Average Basket"],
            [
                { name: "Dynamic Column", role: "columnValues", byMember: { Sales: salesSorted, Quantity: qtySorted }, formatByMember: { Sales: "$#,##0", Quantity: "#,##0" } },
                { name: "Dynamic Line", role: "lineValues", byMember: { "Profit Margin": marginSorted, "Average Basket": basketSorted }, formatByMember: { "Profit Margin": "0.00%", "Average Basket": "$#,##0.00" } },
            ],
        );
        visual.update(updateOptions(dv, 1100, 460));

        expect(xLabels()).toEqual(["Apr", "Feb", "Jan", "Mar"]);
        expect(q("text.msc-label[data-key='column|Measures.DynamicColumn|m:Sales']").map(e => e.textContent))
            .toEqual(["$160M", "$145M", "$125M", "$110M"]);

        // Tooltip at index 0 corresponds to "Apr" with "$160,000,000"
        const tip = buildTooltip({
            model: (visual as unknown as { model: never }).model,
            visibleSeries: (visual as unknown as { visible: never }).visible,
            scales: (visual as unknown as { scales: never }).scales,
            locale: "en-US",
        }, 0);
        expect(tip[0].header).toBe("Apr");
        expect(tip[0].value).toBe("$160,000,000");
    });

    it("supports sorting on date hierarchies and active Drill Down levels", () => {
        const dv = buildHierarchyDataView(
            [
                { name: "Year", values: ["2026", "2026", "2025", "2025"] },
                { name: "Quarter", values: ["Q2", "Q1", "Q2", "Q1"] },
            ],
            ["Sales"],
            ["Margin"],
            [
                { name: "Dynamic Column", role: "columnValues", byMember: { Sales: [140e6, 120e6, 110e6, 100e6] }, formatByMember: { Sales: "$#,##0" } },
                { name: "Dynamic Line", role: "lineValues", byMember: { Margin: [0.22, 0.20, 0.19, 0.17] }, formatByMember: { Margin: "0.00%" } },
            ],
        );
        visual.update(updateOptions(dv, 1000, 440));
        expect(xLabels()).toEqual(["2026 · Q2", "2026 · Q1", "2025 · Q2", "2025 · Q1"]);
    });
});
