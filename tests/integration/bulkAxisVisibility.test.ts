import powerbi from "powerbi-visuals-api";
import { beforeEach, describe, expect, it } from "vitest";
import { Visual } from "../../src/visual";
import {
    buildDataView, buildDualLegendDataView, buildHierarchyDataView, createFakeHost, MONTHS, pick, seriesObjects,
    updateOptions,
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
const plotH = () => Number(element.querySelector("rect.msc-overlay")!.getAttribute("height"));
const barRelativeYs = (key: string) =>
    q(`g.msc-col-series[data-key="${key}"] rect.msc-bar`).map(r => Number(r.getAttribute("y")) / plotH());

describe("Global and Bulk Axis Visibility Controls", () => {
    const baseMeasures = () => [
        { name: "Sales", role: "columnValues" as const, values: [100e6, 125e6, 110e6] },
        { name: "Qty", role: "columnValues" as const, values: [1000, 1250, 1100] },
        { name: "Margin", role: "lineValues" as const, values: [0.18, 0.21, 0.19] },
        { name: "Basket", role: "lineValues" as const, values: [1.1e6, 1.25e6, 1.15e6] },
    ];

    it("1 & 2. hides ALL axes with one setting (Show All Axes = off) and restores previous settings when re-enabled", () => {
        visual.update(updateOptions(buildDataView(["Jan", "Feb", "Mar"], baseMeasures()), 900, 420));
        expect(q("g.msc-axis").length).toBe(4);
        expect(q("text.msc-x-label").length).toBe(3);

        // Disable master override
        visual.update(updateOptions(buildDataView(["Jan", "Feb", "Mar"], baseMeasures(), {
            axesVisibility: { showAllAxes: false },
        }), 900, 420));
        expect(q("g.msc-axis").length).toBe(0);
        expect(q("text.msc-x-label").length).toBe(0);
        expect(q("line.msc-x-baseline").length).toBe(0);
        expect(q("line.msc-x-tick").length).toBe(0);
        expect(q("text.msc-x-title").length).toBe(0);

        // Re-enable master override
        visual.update(updateOptions(buildDataView(["Jan", "Feb", "Mar"], baseMeasures(), {
            axesVisibility: { showAllAxes: true },
        }), 900, 420));
        expect(q("g.msc-axis").length).toBe(4);
        expect(q("text.msc-x-label").length).toBe(3);
    });

    it("3 & 4. hides all Column axes without affecting Line axes, and vice versa", () => {
        visual.update(updateOptions(buildDataView(["Jan", "Feb", "Mar"], baseMeasures(), {
            columnAxis: { show: false },
        }), 900, 420));
        expect(q("g.msc-axis[data-kind='column']").length).toBe(0);
        expect(q("g.msc-axis[data-kind='line']").length).toBe(2);

        visual.update(updateOptions(buildDataView(["Jan", "Feb", "Mar"], baseMeasures(), {
            lineAxis: { show: false },
        }), 900, 420));
        expect(q("g.msc-axis[data-kind='column']").length).toBe(2);
        expect(q("g.msc-axis[data-kind='line']").length).toBe(0);
    });

    it("5 & 6. global override beats group & series settings, and restores individual showAxis when re-enabled", () => {
        const measures = [
            { name: "Sales", role: "columnValues" as const, values: [100, 200], objects: seriesObjects({ showAxis: false }) },
            { name: "Qty", role: "columnValues" as const, values: [10, 20] },
            { name: "Margin", role: "lineValues" as const, values: [0.1, 0.2] },
        ];
        visual.update(updateOptions(buildDataView(["Jan", "Feb"], measures, {
            axesVisibility: { showAllAxes: false },
        }), 900, 420));
        expect(q("g.msc-axis").length).toBe(0);

        // Re-enable global override: Sales individual showAxis=false is preserved!
        visual.update(updateOptions(buildDataView(["Jan", "Feb"], measures, {
            axesVisibility: { showAllAxes: true },
        }), 900, 420));
        expect(q("g.msc-axis").map(a => a.getAttribute("data-key"))).toEqual([
            "column|Sum(Fact.Qty)",
            "line|Sum(Fact.Margin)",
        ]);
    });

    it("7. newly added measures inherit group-level visibility", () => {
        const twoCols = baseMeasures().slice(0, 2);
        const threeCols = [...twoCols, { name: "Orders", role: "columnValues" as const, values: [50, 60, 70] }];
        visual.update(updateOptions(buildDataView(["Jan", "Feb", "Mar"], threeCols, {
            columnAxis: { show: false },
        }), 900, 420));
        expect(q("g.msc-axis[data-kind='column']").length).toBe(0);
    });

    it("8. dynamic Column Legend and Line Legend series respect group-level and global settings", () => {
        const dv = buildDualLegendDataView(MONTHS.slice(0, 3), ["Sales", "Quantity"], ["Profit", "Margin"], [
            { name: "Dynamic Column", role: "columnValues", byMember: pick(["Sales", "Quantity"]) },
            { name: "Dynamic Line", role: "lineValues", byMember: pick(["Profit", "Margin"]) },
        ], { globalObjects: { columnAxis: { show: false } } });
        visual.update(updateOptions(dv, 1000, 450));
        expect(q("g.msc-axis[data-kind='column']").length).toBe(0);
        expect(q("g.msc-axis[data-kind='line']").length).toBe(2);

        const dvGlobalOff = buildDualLegendDataView(MONTHS.slice(0, 3), ["Sales", "Quantity"], ["Profit", "Margin"], [
            { name: "Dynamic Column", role: "columnValues", byMember: pick(["Sales", "Quantity"]) },
            { name: "Dynamic Line", role: "lineValues", byMember: pick(["Profit", "Margin"]) },
        ], { globalObjects: { axesVisibility: { showAllAxes: false } } });
        visual.update(updateOptions(dvGlobalOff, 1000, 450));
        expect(q("g.msc-axis").length).toBe(0);
        expect(q("text.msc-x-label").length).toBe(0);
    });

    it("9 & 10. settings remain unchanged across Drill Down / Drill Up and are never stored per category/month", () => {
        const dvYear = buildHierarchyDataView([{ name: "Year", values: ["2025", "2026"] }], ["Sales", "Quantity"], ["Profit"], [
            { name: "Dynamic Column", role: "columnValues", byMember: { Sales: [100e6, 125e6], Quantity: [1000, 1250] } },
            { name: "Dynamic Line", role: "lineValues", byMember: { Profit: [10e6, 15e6] } },
        ], { globalObjects: { columnAxis: { show: false } } });
        visual.update(updateOptions(dvYear, 1000, 450));
        expect(q("g.msc-axis[data-kind='column']").length).toBe(0);
        expect(q("g.msc-axis[data-kind='line']").length).toBe(1);

        // Drill Down to Quarter
        const dvQuarter = buildHierarchyDataView([{ name: "Quarter", values: ["Q1", "Q2", "Q3", "Q4"] }], ["Sales", "Quantity"], ["Profit"], [
            { name: "Dynamic Column", role: "columnValues", byMember: { Sales: [25e6, 30e6, 32e6, 38e6], Quantity: [250, 300, 320, 380] } },
            { name: "Dynamic Line", role: "lineValues", byMember: { Profit: [2.5e6, 3.2e6, 3.5e6, 4.1e6] } },
        ], { globalObjects: { columnAxis: { show: false } } });
        visual.update(updateOptions(dvQuarter, 1000, 450));
        expect(q("g.msc-axis[data-kind='column']").length).toBe(0);
        expect(q("g.msc-axis[data-kind='line']").length).toBe(1);

        // Formatting model exposes global/bulk cards with topLevelToggle, never per-month axis settings
        const cards = visual.getFormattingModel().cards as powerbi.visuals.FormattingCard[];
        const globalCard = cards.find(c => c.uid === "axesVisibilityCard")!;
        expect(globalCard.topLevelToggle?.control.properties.value).toBe(true);
        const rangeCard = cards.find(c => c.uid === "rangeCard")!;
        const items = (rangeCard.groups[0] as powerbi.visuals.FormattingGroup).container!.containerItems;
        expect(items.some(i => i.displayName.includes("Q1"))).toBe(false);

        // When Global Show All Axes is off, X/Column/Line cards are disabled while Gridlines stays enabled
        const dvOff = buildHierarchyDataView([{ name: "Year", values: ["2025", "2026"] }], ["Sales"], ["Profit"], [
            { name: "Dynamic Column", role: "columnValues", byMember: { Sales: [100e6, 125e6] } },
            { name: "Dynamic Line", role: "lineValues", byMember: { Profit: [10e6, 15e6] } },
        ], { globalObjects: { axesVisibility: { showAllAxes: false } } });
        visual.update(updateOptions(dvOff, 1000, 450));
        const cardsOff = visual.getFormattingModel().cards as powerbi.visuals.FormattingCard[];
        expect(cardsOff.find(c => c.uid === "axesVisibilityCard")!.topLevelToggle?.control.properties.value).toBe(false);
        expect(cardsOff.find(c => c.uid === "xCard")!.disabled).toBe(true);
        expect(cardsOff.find(c => c.uid === "columnAxisCard")!.disabled).toBe(true);
        expect(cardsOff.find(c => c.uid === "lineAxisCard")!.disabled).toBe(true);
        expect(cardsOff.find(c => c.uid === "gridCard")!.disabled).toBeUndefined();
    });

    it("11 & 12. gridlines remain independently configurable and series retain original positions & scales when axes are hidden", () => {
        visual.update(updateOptions(buildDataView(["Jan", "Feb", "Mar"], baseMeasures(), {
            gridlines: { show: true },
        }), 900, 420));
        const beforeSales = barRelativeYs("column|Sum(Fact.Sales)");
        const beforeQty = barRelativeYs("column|Sum(Fact.Qty)");
        expect(q("line.msc-gridline").length).toBeGreaterThan(0);

        visual.update(updateOptions(buildDataView(["Jan", "Feb", "Mar"], baseMeasures(), {
            axesVisibility: { showAllAxes: false },
            gridlines: { show: true },
        }), 900, 420));
        expect(q("g.msc-axis").length).toBe(0);
        expect(q("text.msc-x-label").length).toBe(0);
        expect(q("line.msc-gridline").length).toBeGreaterThan(0);
        barRelativeYs("column|Sum(Fact.Sales)").forEach((v, i) => expect(v).toBeCloseTo(beforeSales[i], 6));
        barRelativeYs("column|Sum(Fact.Qty)").forEach((v, i) => expect(v).toBeCloseTo(beforeQty[i], 6));
    });
});
