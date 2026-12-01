import powerbi from "powerbi-visuals-api";
import { beforeEach, describe, expect, it } from "vitest";
import { Visual } from "../../src/visual";
import { resolveScales, planAxes } from "../../src/scales/scaleResolver";
import { parseGlobalSettings } from "../../src/settings";
import { buildDataView, buildDualLegendDataView, buildHierarchyDataView, createFakeHost, seriesObjects, updateOptions } from "../fixtures/fakes";

let element: HTMLElement;
let visual: Visual;

beforeEach(() => {
    element = document.createElement("div");
    document.body.replaceChildren(element);
    const fake = createFakeHost();
    visual = new Visual({ element, host: fake.host } as unknown as powerbi.extensibility.visual.VisualConstructorOptions);
});

const q = (sel: string) => Array.from(element.querySelectorAll(sel));
const clickLegend = (key: string) => element.querySelector(`g.msc-legend-item[data-key="${key}"]`)!
    .dispatchEvent(new MouseEvent("click", { bubbles: true }));

describe("Mode 1 — Independent per Series (no regression)", () => {
    it("keeps independent scales and manual per-series scaleGroup intact", () => {
        const dv = buildDataView(["A", "B"], [
            { name: "C1", role: "columnValues", values: [10, 20] },
            { name: "C2", role: "columnValues", values: [1000, 2000] },
            { name: "L1", role: "lineValues", values: [1, 2], objects: seriesObjects({ scaleGroup: 1 }) },
            { name: "L2", role: "lineValues", values: [10, 20], objects: seriesObjects({ scaleGroup: 1 }) },
        ], { scaleGrouping: { mode: "independent" } });
        visual.update(updateOptions(dv, 900, 420));

        const scales = (visual as unknown as { scales: Map<string, { domain: [number, number] }> }).scales;
        expect(scales.get("column|Sum(Fact.C1)")!.domain[1]).toBeLessThan(100);
        expect(scales.get("column|Sum(Fact.C2)")!.domain[1]).toBeGreaterThanOrEqual(2000);
        expect(scales.get("line|Sum(Fact.L1)")!.domain).toEqual(scales.get("line|Sum(Fact.L2)")!.domain);
        expect(q("g.msc-axis").length).toBe(3); // C1, C2, and shared L1/L2
    });
});

describe("Mode 2 — Shared by Type", () => {
    it("shares one scale for all Column series and one independent scale for all Line series, with identical pixel coordinates for equal values", () => {
        const dv = buildDataView(["Jan", "Feb", "Mar"], [
            { name: "ColA", role: "columnValues", values: [100, 200, 150] },
            { name: "ColB", role: "columnValues", values: [200, 1000, 500] },
            { name: "LineA", role: "lineValues", values: [10, 20, 15] },
            { name: "LineB", role: "lineValues", values: [20, 100, 50] },
        ], { scaleGrouping: { mode: "sharedByType" } });
        visual.update(updateOptions(dv, 900, 420));

        const scales = (visual as unknown as { scales: Map<string, { domain: [number, number] }> }).scales;
        const colADom = scales.get("column|Sum(Fact.ColA)")!.domain;
        const colBDom = scales.get("column|Sum(Fact.ColB)")!.domain;
        const lineADom = scales.get("line|Sum(Fact.LineA)")!.domain;
        const lineBDom = scales.get("line|Sum(Fact.LineB)")!.domain;

        expect(colADom).toEqual(colBDom);
        expect(lineADom).toEqual(lineBDom);
        expect(colADom).not.toEqual(lineADom);

        // Actual rendered pixel coordinate check: value 200 in ColA (index 1) === value 200 in ColB (index 0)
        const colAY = Number(element.querySelector(`g.msc-col-series[data-key="column|Sum(Fact.ColA)"] rect.msc-bar[data-index="1"]`)!.getAttribute("y"));
        const colBY = Number(element.querySelector(`g.msc-col-series[data-key="column|Sum(Fact.ColB)"] rect.msc-bar[data-index="0"]`)!.getAttribute("y"));
        expect(colAY).toBeCloseTo(colBY, 4);

        // Actual rendered pixel coordinate check: value 20 in LineA (index 1) === value 20 in LineB (index 0)
        const lineAY = Number(element.querySelector(`g.msc-line-series[data-key="line|Sum(Fact.LineA)"] circle.msc-marker[data-index="1"]`)!.getAttribute("cy"));
        const lineBY = Number(element.querySelector(`g.msc-line-series[data-key="line|Sum(Fact.LineB)"] circle.msc-marker[data-index="0"]`)!.getAttribute("cy"));
        expect(lineAY).toBeCloseTo(lineBY, 4);

        // One axis for Column group and one for Line group
        expect(q("g.msc-axis[data-kind='column']").length).toBe(1);
        expect(q("g.msc-axis[data-kind='line']").length).toBe(1);
    });

    it("keeps shared group axis visible if at least one series in the group has showAxis=true, and hides only when all have showAxis=false", () => {
        const dvOneOff = buildDataView(["Jan", "Feb"], [
            { name: "ColA", role: "columnValues", values: [100, 200], objects: seriesObjects({ showAxis: false }) },
            { name: "ColB", role: "columnValues", values: [200, 400], objects: seriesObjects({ showAxis: true }) },
        ], { scaleGrouping: { mode: "sharedByType" } });
        visual.update(updateOptions(dvOneOff, 900, 420));
        expect(q("g.msc-axis[data-kind='column']").length).toBe(1);

        const dvAllOff = buildDataView(["Jan", "Feb"], [
            { name: "ColA", role: "columnValues", values: [100, 200], objects: seriesObjects({ showAxis: false }) },
            { name: "ColB", role: "columnValues", values: [200, 400], objects: seriesObjects({ showAxis: false }) },
        ], { scaleGrouping: { mode: "sharedByType" } });
        visual.update(updateOptions(dvAllOff, 900, 420));
        expect(q("g.msc-axis[data-kind='column']").length).toBe(0);
    });
});

describe("Mode 3 — Unified Scale", () => {
    it("unifies Column and Line series onto the exact same domain and pixel coordinate transform (with negative/zero/null/NaN/Infinity)", () => {
        const dv = buildDataView(["Jan", "Feb", "Mar", "Apr"], [
            { name: "Col", role: "columnValues", format: "$#,##0", values: [-50, 0, 500, null] },
            { name: "Line", role: "lineValues", format: "0.0%", values: [500, Number.NaN, 1000, Number.POSITIVE_INFINITY] },
        ], { scaleGrouping: { mode: "unified" } });
        visual.update(updateOptions(dv, 900, 420));

        const scales = (visual as unknown as { scales: Map<string, { domain: [number, number] }> }).scales;
        const colDom = scales.get("column|Sum(Fact.Col)")!.domain;
        const lineDom = scales.get("line|Sum(Fact.Line)")!.domain;
        expect(colDom).toEqual(lineDom);
        expect(colDom[0]).toBeLessThanOrEqual(-50);
        expect(colDom[1]).toBeGreaterThanOrEqual(1000);

        // Actual rendered pixel coordinate check: value 500 in Col (index 2) === value 500 in Line (index 0)
        const colY = Number(element.querySelector(`g.msc-col-series[data-key="column|Sum(Fact.Col)"] rect.msc-bar[data-index="2"]`)!.getAttribute("y"));
        const lineY = Number(element.querySelector(`g.msc-line-series[data-key="line|Sum(Fact.Line)"] circle.msc-marker[data-index="0"]`)!.getAttribute("cy"));
        expect(colY).toBeCloseTo(lineY, 4);

        // Both axes shown with identical domain, and independently hideable
        expect(q("g.msc-axis[data-kind='column']").length).toBe(1);
        expect(q("g.msc-axis[data-kind='line']").length).toBe(1);

        // Number formatting preserved per series
        expect(q("text.msc-label").some(e => e.textContent === "$500")).toBe(true);
    });

    it("allows independent visibility of Column and Line axes in Unified mode", () => {
        const dv = buildDataView(["Jan", "Feb"], [
            { name: "Col", role: "columnValues", values: [100, 200] },
            { name: "Line", role: "lineValues", values: [150, 300] },
        ], { scaleGrouping: { mode: "unified" }, lineAxis: { show: false } });
        visual.update(updateOptions(dv, 900, 420));
        expect(q("g.msc-axis[data-kind='column']").length).toBe(1);
        expect(q("g.msc-axis[data-kind='line']").length).toBe(0);
    });
});

describe("Mode switching, Manual/Auto ranges, Legend toggling, and Drill Down", () => {
    it("supports Manual ranges in Shared/Unified, disables per-series range slices, and restores per-series ranges when returning to Independent", () => {
        const measures = [
            { name: "ColA", role: "columnValues" as const, values: [100, 200], objects: seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 500 }) },
            { name: "LineA", role: "lineValues" as const, values: [10, 20], objects: seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 50 }) },
        ];

        // Switch to Unified with manual bounds [0, 1000]
        visual.update(updateOptions(buildDataView(["Jan", "Feb"], measures, {
            scaleGrouping: { mode: "unified", unifiedRangeMode: "manual", unifiedMin: 0, unifiedMax: 1000 },
        }), 900, 420));
        let scales = (visual as unknown as { scales: Map<string, { domain: [number, number] }> }).scales;
        expect(scales.get("column|Sum(Fact.ColA)")!.domain).toEqual([0, 1000]);
        expect(scales.get("line|Sum(Fact.LineA)")!.domain).toEqual([0, 1000]);

        // Per-series range slices are disabled in rangeCard while preserving values
        const cards = visual.getFormattingModel().cards as powerbi.visuals.FormattingCard[];
        const rangeCard = cards.find(c => c.uid === "rangeCard")!;
        const items = (rangeCard.groups[0] as powerbi.visuals.FormattingGroup).container!.containerItems;
        expect(items[0].slices!.find(sl => sl.uid.endsWith("_rangeMode"))!.disabled).toBe(true);
        expect(items[0].slices!.find(sl => sl.uid.endsWith("_rangeMax"))!.control.properties).toMatchObject({ value: 500 });

        // Switch back to Independent → per-series [0, 500] and [0, 50] are restored!
        visual.update(updateOptions(buildDataView(["Jan", "Feb"], measures, {
            scaleGrouping: { mode: "independent" },
        }), 900, 420));
        scales = (visual as unknown as { scales: Map<string, { domain: [number, number] }> }).scales;
        expect(scales.get("column|Sum(Fact.ColA)")!.domain).toEqual([0, 500]);
        expect(scales.get("line|Sum(Fact.LineA)")!.domain).toEqual([0, 50]);
    });

    it("recalculates Shared/Unified domain when Legend items are toggled and across Drill Down / Drill Up", () => {
        const dv = buildDualLegendDataView(
            ["2025", "2026"],
            ["Small", "Large"],
            ["Rate"],
            [
                { name: "DynCol", role: "columnValues", byMember: { Small: [10, 20], Large: [1000, 2000] } },
                { name: "DynLine", role: "lineValues", byMember: { Rate: [5, 10] } },
            ],
            { globalObjects: { scaleGrouping: { mode: "unified" } } },
        );
        visual.update(updateOptions(dv, 1000, 450));
        let scales = (visual as unknown as { scales: Map<string, { domain: [number, number] }> }).scales;
        expect(scales.get("column|Measures.DynCol|m:Small")!.domain[1]).toBeGreaterThanOrEqual(2000);

        // Hide "Large" via Column Legend → Unified domain shrinks to fit Small (20) & Rate (10)
        clickLegend("column|Measures.DynCol|m:Large");
        scales = (visual as unknown as { scales: Map<string, { domain: [number, number] }> }).scales;
        expect(scales.get("column|Measures.DynCol|m:Small")!.domain[1]).toBeLessThan(100);

        // Drill Down to Quarter preserves Unified mode and recalculates for Quarter values
        const dvQ = buildHierarchyDataView(
            [{ name: "Quarter", values: ["Q1", "Q2"] }],
            ["Small"],
            ["Rate"],
            [
                { name: "DynCol", role: "columnValues", byMember: { Small: [40, 80] } },
                { name: "DynLine", role: "lineValues", byMember: { Rate: [12, 18] } },
            ],
            { globalObjects: { scaleGrouping: { mode: "unified" } } },
        );
        visual.update(updateOptions(dvQ, 1000, 450));
        scales = (visual as unknown as { scales: Map<string, { domain: [number, number] }> }).scales;
        expect(scales.get("column|Measures.DynCol|m:Small")!.domain).toEqual(scales.get("line|Measures.DynLine|m:Rate")!.domain);
        expect(scales.get("column|Measures.DynCol|m:Small")!.domain[1]).toBeGreaterThanOrEqual(80);
    });

    it("pure scaleResolver/planAxes unit sanity for parseGlobalSettings defaults", () => {
        const g = parseGlobalSettings(undefined);
        expect(g.scaleGrouping.mode).toBe("independent");
        expect(resolveScales([], 5, g.scaleGrouping).size).toBe(0);
        expect(planAxes([], new Map(), g.scaleGrouping)).toEqual([]);
    });
});
