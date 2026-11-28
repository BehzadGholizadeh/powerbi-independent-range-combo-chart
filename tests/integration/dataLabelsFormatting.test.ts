import powerbi from "powerbi-visuals-api";
import { beforeEach, describe, expect, it } from "vitest";
import { Visual } from "../../src/visual";
import { buildTooltip } from "../../src/interactions/tooltip";
import {
    buildDataView, buildDualLegendDataView, createFakeHost, MONTHS, seriesObjects, updateOptions,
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

describe("Column and Line Data Labels", () => {
    it("renders Column and Line data labels by default when enabled, and hides them when disabled", () => {
        const dvDefault = buildDataView(["January", "February"], [
            { name: "Sales", role: "columnValues", format: "$#,##0", values: [125000000, 145000000] },
            { name: "Margin", role: "lineValues", format: "0.00%", values: [0.1875, 0.215] },
        ]);
        visual.update(updateOptions(dvDefault, 900, 420));
        expect(q("text.msc-label[data-key='column|Sum(Fact.Sales)']").map(e => e.textContent)).toEqual(["$125M", "$145M"]);
        expect(q("text.msc-label[data-key='line|Sum(Fact.Margin)']").map(e => e.textContent)).toEqual(["18.75%", "21.50%"]);

        const dvOff = buildDataView(["January", "February"], [
            { name: "Sales", role: "columnValues", format: "$#,##0", values: [125000000, 145000000] },
            { name: "Margin", role: "lineValues", format: "0.00%", values: [0.1875, 0.215] },
        ], { columnDataLabels: { show: false }, lineDataLabels: { show: false } });
        visual.update(updateOptions(dvOff, 900, 420));
        expect(q("text.msc-label").length).toBe(0);
    });

    it("enables Column and Line data labels independently", () => {
        const dv1 = buildDataView(["Jan", "Feb"], [
            { name: "Sales", role: "columnValues", format: "$#,##0", values: [125000000, 130000000] },
            { name: "Margin", role: "lineValues", format: "0.00%", values: [0.1875, 0.205] },
        ], { columnDataLabels: { show: true, displayUnits: "1000000", decimals: 0 }, lineDataLabels: { show: false } });
        visual.update(updateOptions(dv1, 800, 400));
        expect(q("text.msc-label[data-key='column|Sum(Fact.Sales)']").map(e => e.textContent)).toEqual(["$125M", "$130M"]);
        expect(q("text.msc-label[data-key='line|Sum(Fact.Margin)']").length).toBe(0);

        const dv2 = buildDataView(["Jan", "Feb"], [
            { name: "Sales", role: "columnValues", format: "$#,##0", values: [125000000, 130000000] },
            { name: "Margin", role: "lineValues", format: "0.00%", values: [0.1875, 0.205] },
        ], { columnDataLabels: { show: false }, lineDataLabels: { show: true, showBackground: true, bold: true } });
        visual.update(updateOptions(dv2, 800, 400));
        expect(q("text.msc-label[data-key='column|Sum(Fact.Sales)']").length).toBe(0);
        const lineLabels = q("text.msc-label[data-key='line|Sum(Fact.Margin)']");
        expect(lineLabels.map(e => e.textContent)).toEqual(["18.75%", "20.50%"]);
        expect(lineLabels[0].getAttribute("font-weight")).toBe("700");
        expect(q("rect.msc-label-bg").length).toBe(2);
    });

    it("supports Column label positions (outsideEnd, insideEnd, insideCenter, insideBase) and per-series hide override", () => {
        for (const pos of ["outsideEnd", "insideEnd", "insideCenter", "insideBase"] as const) {
            const dv = buildDataView(["Jan", "Feb"], [
                { name: "Sales", role: "columnValues", format: "#,##0", values: [100, 200] },
                { name: "Qty", role: "columnValues", format: "#,##0", values: [50, 80], objects: seriesObjects({ showLabels: false }) },
            ], { columnDataLabels: { show: true, position: pos, displayUnits: "1" } });
            visual.update(updateOptions(dv, 800, 400));
            expect(q("text.msc-label[data-key='column|Sum(Fact.Sales)']").length).toBe(2);
            expect(q("text.msc-label[data-key='column|Sum(Fact.Qty)']").length).toBe(0);
        }
    });

    it("avoids overlapping labels on dense data via collision detection", () => {
        const cats = Array.from({ length: 40 }, (_, i) => `P${i + 1}`);
        const vals1 = cats.map((_, i) => 100 + i * 5);
        const vals2 = cats.map((_, i) => 102 + i * 5);
        const dv = buildDataView(cats, [
            { name: "Line A", role: "lineValues", format: "#,##0", values: vals1 },
            { name: "Line B", role: "lineValues", format: "#,##0", values: vals2 },
        ], { lineDataLabels: { show: true, displayUnits: "1" } });
        visual.update(updateOptions(dv, 500, 300));
        const labels = q("text.msc-label");
        expect(labels.length).toBeGreaterThan(0);
        expect(labels.length).toBeLessThan(80);
    });
});

describe("Dynamic format strings, axis numbers and tooltips", () => {
    it("formats two independent dynamic legends with distinct currencies and percentages in labels, axes and tooltips", () => {
        const dv = buildDualLegendDataView(
            MONTHS.slice(0, 3),
            ["Sales", "Quantity"],
            ["Profit Margin", "Average Basket"],
            [
                {
                    name: "Dynamic Column",
                    role: "columnValues",
                    byMember: { Sales: [125000000, 135000000, 145000000], Quantity: [12500, 13200, 14100] },
                    formatByMember: { Sales: "$#,##0", Quantity: "#,##0" },
                },
                {
                    name: "Dynamic Line",
                    role: "lineValues",
                    byMember: { "Profit Margin": [0.1875, 0.195, 0.21], "Average Basket": [1250000.5, 1280000.25, 1310000.75] },
                    formatByMember: { "Profit Margin": "0.00%", "Average Basket": "$#,##0.00" },
                },
            ],
            {
                globalObjects: {
                    columnDataLabels: { show: true, displayUnits: "0" },
                    lineDataLabels: { show: true, displayUnits: "1" },
                    columnAxis: { displayUnits: "1000", decimals: 0 },
                },
            },
        );
        visual.update(updateOptions(dv, 1100, 480));

        // Labels present for both dynamic column and dynamic line series
        expect(q("text.msc-label").some(e => e.textContent?.includes("%"))).toBe(true);
        expect(q("text.msc-label").some(e => e.textContent?.startsWith("$"))).toBe(true);

        // Axis ticks use Thousands (K) for column axis as configured
        const colTicks = q("g.msc-axis[data-kind='column'] text:not(.msc-axis-title)").map(e => e.textContent);
        expect(colTicks.some(t => t?.includes("K"))).toBe(true);

        // Hover tooltip shows full unscaled formatted values with currency and %
        const overlay = element.querySelector("rect.msc-overlay")!;
        overlay.getBoundingClientRect = () => ({ left: 0, top: 0, width: 900, height: 350, right: 900, bottom: 350, x: 0, y: 0, toJSON: () => ({}) });
        overlay.dispatchEvent(new MouseEvent("mousemove", { clientX: 50, clientY: 100, bubbles: true }));
        expect(fake.host.tooltipService.show).toHaveBeenCalled();
        const tipItems = (fake.host.tooltipService.show as ReturnType<typeof import("vitest").vi.fn>).mock.calls[0][0].dataItems as powerbi.extensibility.VisualTooltipDataItem[];
        expect(tipItems.map(i => [i.displayName, i.value])).toEqual([
            ["Sales", "$125,000,000"],
            ["Quantity", "12,500"],
            ["Profit Margin", "18.75%"],
            ["Average Basket", "$1,250,000.50"],
        ]);
    });

    it("respects tooltips.show = false", () => {
        const dv = buildDataView(["Jan"], [{ name: "S", role: "columnValues", values: [100] }], { tooltips: { show: false } });
        visual.update(updateOptions(dv, 600, 300));
        const overlay = element.querySelector("rect.msc-overlay")!;
        overlay.dispatchEvent(new MouseEvent("mousemove", { clientX: 100, clientY: 100, bubbles: true }));
        expect(fake.host.tooltipService.show).not.toHaveBeenCalled();
        expect(buildTooltip({ model: (visual as unknown as { model: never }).model, visibleSeries: [], scales: new Map() }, 0)).toEqual([]);
    });
});
