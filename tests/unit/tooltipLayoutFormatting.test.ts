import powerbi from "powerbi-visuals-api";
import { describe, expect, it } from "vitest";
import { transform } from "../../src/data/dataTransform";
import { resolveScales, planAxes } from "../../src/scales/scaleResolver";
import { buildTooltip } from "../../src/interactions/tooltip";
import { categoryIndexAt, computeLayout, layoutLegend } from "../../src/rendering/layout";
import { buildFormattingModel } from "../../src/formatting/formattingModel";
import { axisTickFormatter, createFormatter, decimalsForStep, isPercentFormat } from "../../src/utils/format";
import { buildDataView, FakeSelectionId, MONTHS, sampleMeasures, seriesObjects } from "../fixtures/fakes";

const deps = {
    createCategoryId: (_c: unknown, i: number) => new FakeSelectionId(`cat:${i}`) as never,
    defaultColor: () => "#118DFF",
    formatCategory: (v: unknown) => String(v),
};

describe("tooltips", () => {
    it("show real (unscaled) values of every visible series for the hovered category", () => {
        const m = transform(buildDataView(MONTHS, sampleMeasures()), deps);
        const items = buildTooltip({ model: m, visibleSeries: m.series, scales: resolveScales(m.series), locale: "en-US" }, 5);
        expect(items.map(i => i.displayName)).toEqual(["Sales Amount", "Sales Quantity", "Profit Margin", "Average Basket Value", "Customer Count"]);
        expect(items.every(i => i.header === "Jun")).toBe(true);
        const byName = Object.fromEntries(items.map(i => [i.displayName, i.value]));
        expect(byName["Sales Amount"]).toBe("$500,000,000");
        expect(byName["Sales Quantity"]).toBe("50,000");
        expect(byName["Profit Margin"]).toBe("25.0");
        expect(byName["Customer Count"]).toBe("1,250");
    });

    it("flags values outside the display range and shows (Blank) for missing values", () => {
        const dv = buildDataView(["A", "B"], [
            { name: "S", role: "lineValues", format: "#,0", values: [150, null], objects: seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 100 }) },
        ]);
        const m = transform(dv, deps);
        const ctx = { model: m, visibleSeries: m.series, scales: resolveScales(m.series), locale: "en-US" };
        expect(buildTooltip(ctx, 0)[0].value).toContain("above display range");
        expect(buildTooltip(ctx, 1)[0].value).toBe("(Blank)");
    });

    it("excludes hidden series and includes tooltip-well measures", () => {
        const dv = buildDataView(["A"], [
            { name: "S", role: "columnValues", values: [1] },
            { name: "H", role: "lineValues", values: [2] },
            { name: "Extra", role: "tooltips", values: [3] },
        ]);
        const m = transform(dv, deps);
        const visible = m.series.filter(s => s.name !== "H");
        const items = buildTooltip({ model: m, visibleSeries: visible, scales: resolveScales(visible) }, 0);
        expect(items.map(i => i.displayName)).toEqual(["S", "Extra"]);
    });

    it("out of bounds index returns nothing", () => {
        const m = transform(buildDataView(["A"], [{ name: "S", role: "columnValues", values: [1] }]), deps);
        expect(buildTooltip({ model: m, visibleSeries: m.series, scales: resolveScales(m.series) }, 7)).toEqual([]);
    });
});

describe("formatting helpers", () => {
    it("display units and decimals", () => {
        expect(createFormatter("#,0", 1e6, 1, 0, "en-US")(1234567)).toBe("1.2M");
        expect(createFormatter("#,0", 1, null, 0, "en-US")(1234567)).toBe("1,234,567");
        expect(createFormatter("0.0%", 1, null, 0, "en-US")(0.256)).toBe("25.6%");
        expect(createFormatter(undefined, 0, null, 0)(null)).toBe("(Blank)");
        // auto units pick a readable unit from the magnitude
        expect(createFormatter("\$#,0", 0, null, 500e6, "en-US")(500e6)).toBe("$500M");
        expect(createFormatter("#,0", 0, null, 50000, "en-US")(50000)).toBe("50K");
        expect(createFormatter("#,0", 0, null, 1250, "en-US")(1250)).toBe("1,250");
        expect(isPercentFormat("0.0%")).toBe(true);
        expect(isPercentFormat("#,0\\%")).toBe(false);
        expect(isPercentFormat("#,0 \"%\"")).toBe(false);
        expect(decimalsForStep(0.25)).toBe(1);
        expect(decimalsForStep(0.05)).toBe(2);
        expect(decimalsForStep(5)).toBe(0);
    });
});

describe("axis tick formatting", () => {
    it("percent axes get decimals from the ×100 step (5%, not 5.00%)", () => {
        const m = transform(buildDataView(["A"], [{ name: "G", role: "lineValues", format: "0.0%", values: [0.1] }]), deps);
        const f = axisTickFormatter(m.series[0], [-0.1, 0.1], 0.05, "en-US");
        expect(f(0.05)).toBe("5%");
        const f2 = axisTickFormatter(m.series[0], [0, 0.02], 0.005, "en-US");
        expect(f2(0.015)).toBe("1.5%");
    });
});

describe("layout", () => {
    const build = (width: number, height: number, measures = sampleMeasures()) => {
        const m = transform(buildDataView(MONTHS, measures), deps);
        const scales = resolveScales(m.series);
        return computeLayout({
            width, height, settings: m.settings,
            legendItems: m.series.map(s => ({ key: s.key, name: s.name, kind: s.kind, color: "#000", hidden: false })),
            categoryLabels: m.category.labels,
            axes: planAxes(m.series, scales),
            seriesByKey: new Map(m.series.map(s => [s.key, s])),
            hasWarnings: false, locale: "en-US",
        });
    };

    it("stacks left and right axes outward from the plot", () => {
        const l = build(1200, 500);
        const left = l.axes.filter(a => a.spec.side === "left");
        const right = l.axes.filter(a => a.spec.side === "right");
        expect(left.length).toBe(2);
        expect(right.length).toBe(3);
        expect(left[0].x).toBe(l.plot.x);
        expect(left[1].x).toBeLessThan(left[0].x);
        expect(right[0].x).toBe(l.plot.x + l.plot.w);
        expect(right[1].x).toBeGreaterThan(right[0].x);
        expect(l.droppedAxes).toBe(0);
    });

    it("resizing: the layout always fits the viewport", () => {
        for (const [w, h] of [[1600, 900], [800, 400], [400, 250], [220, 160]]) {
            const l = build(w, h);
            expect(l.plot.x + l.plot.w).toBeLessThanOrEqual(w);
            expect(l.plot.y + l.plot.h).toBeLessThanOrEqual(h);
            expect(l.plot.w).toBeGreaterThan(0);
            expect(l.plot.h).toBeGreaterThan(0);
            const axesW = l.axes.reduce((a, x) => a + x.width, 0);
            expect(axesW).toBeLessThanOrEqual(w * 0.6);
        }
    });

    it("drops outer axes when the visual is too narrow (and reports it)", () => {
        const l = build(260, 300);
        expect(l.droppedAxes).toBeGreaterThan(0);
        expect(l.axes.length + l.droppedAxes).toBe(5);
    });

    it("rotates category labels when they do not fit", () => {
        expect(build(1600, 400).xAxis.angle).toBe(0);
        const narrow = build(300, 400);
        expect(narrow.xAxis.angle).toBe(45);
    });

    it("legend wraps to new rows", () => {
        const items = Array.from({ length: 6 }, (_, i) => ({ key: `k${i}`, name: `A long series name ${i}`, kind: "line" as const, color: "#000", hidden: false }));
        const one = layoutLegend(items, 5000, 12);
        const many = layoutLegend(items, 300, 12);
        expect(new Set(one.items.map(i => i.y)).size).toBe(1);
        expect(new Set(many.items.map(i => i.y)).size).toBeGreaterThan(1);
        expect(many.height).toBeGreaterThan(one.height);
    });

    it("categoryIndexAt maps x (including inter-band gaps) to category index", () => {
        const l = build(800, 400);
        const xb = l.xBand;
        expect(categoryIndexAt(xb, (xb(0) ?? 0) + 1)).toBe(0);
        expect(categoryIndexAt(xb, (xb(11) ?? 0) + xb.bandwidth() - 1)).toBe(11);
        expect(categoryIndexAt(xb, -50)).toBe(-1);
        expect(categoryIndexAt(xb, l.plot.w + 50)).toBe(-1);
    });
});

describe("format pane model", () => {
    const m = transform(buildDataView(MONTHS, sampleMeasures()), deps);
    const fm = buildFormattingModel(m, resolveScales(m.series));

    it("one Series card with a container item per series (scales to N series)", () => {
        const card = fm.cards.find(c => "uid" in c && c.uid === "seriesCard") as powerbi.visuals.FormattingCard;
        const group = card.groups[0] as powerbi.visuals.FormattingGroup;
        expect(group.container!.containerItems.map(i => i.displayName)).toEqual([
            "Sales Amount (Column)", "Sales Quantity (Column)", "Profit Margin (Line)", "Average Basket Value (Line)", "Customer Count (Line)",
        ]);
    });

    it("per-series slices use a metadata selector bound to the measure", () => {
        const card = fm.cards.find(c => "uid" in c && c.uid === "rangeCard") as powerbi.visuals.FormattingCard;
        const item = (card.groups[0] as powerbi.visuals.FormattingGroup).container!.containerItems[0];
        const ctl = item.slices![0].control as { properties: { descriptor: powerbi.visuals.FormattingDescriptor } };
        expect(ctl.properties.descriptor).toEqual({ objectName: "series", propertyName: "rangeMode", selector: { metadata: "Sum(Fact.SalesAmount)" } });
    });

    it("line-only settings appear only for line series; manual boxes only in manual modes", () => {
        const names = (cardUid: string, idx: number) => {
            const card = fm.cards.find(c => "uid" in c && c.uid === cardUid) as powerbi.visuals.FormattingCard;
            return (card.groups[0] as powerbi.visuals.FormattingGroup).container!.containerItems[idx].slices!.map(s => (s.control.properties as { descriptor: { propertyName: string } }).descriptor.propertyName);
        };
        expect(names("seriesCard", 0)).not.toContain("lineWidth");
        expect(names("seriesCard", 2)).toContain("lineWidth");
        expect(names("rangeCard", 0)).not.toContain("rangeMin");
        expect(names("rangeCard", 0)).toContain("includeZero");
    });

    it("manual mode shows min/max; empty boxes are pre-filled with the drawn bound", () => {
        const measures = sampleMeasures();
        measures[2].objects = seriesObjects({ rangeMode: "manual", rangeMax: 100 });
        const m2 = transform(buildDataView(MONTHS, measures), deps);
        const sc = resolveScales(m2.series);
        const fm2 = buildFormattingModel(m2, sc);
        const card = fm2.cards.find(c => "uid" in c && c.uid === "rangeCard") as powerbi.visuals.FormattingCard;
        const slices = (card.groups[0] as powerbi.visuals.FormattingGroup).container!.containerItems[2].slices!;
        const get = (p: string) => slices.find(s => (s.control.properties as { descriptor: { propertyName: string } }).descriptor.propertyName === p)!.control.properties as { value: number };
        expect(get("rangeMax").value).toBe(100);
        expect(get("rangeMin").value).toBe(sc.get(m2.series[2].key)!.range.min);
    });

    it("global cards are present", () => {
        const uids = fm.cards.map(c => ("uid" in c ? c.uid : ""));
        expect(uids).toEqual(expect.arrayContaining([
            "legendCard", "xCard", "columnAxisCard", "lineAxisCard", "gridCard",
            "columnDataLabelsCard", "lineDataLabelsCard", "tooltipsCard", "generalCard",
        ]));
    });
});
