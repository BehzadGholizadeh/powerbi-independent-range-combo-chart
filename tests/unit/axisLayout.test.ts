import { describe, expect, it } from "vitest";
import powerbi from "powerbi-visuals-api";
import { transform } from "../../src/data/dataTransform";
import { gridReference, planAxes, resolveScales } from "../../src/scales/scaleResolver";
import { computeLayout, tickCountFor } from "../../src/rendering/layout";
import { buildDataView, FakeSelectionId, MONTHS, sampleMeasures, seriesObjects } from "../fixtures/fakes";

const deps = {
    createCategoryId: (_c: unknown, i: number) => new FakeSelectionId(`cat:${i}`) as never,
    defaultColor: () => "#118DFF",
    formatCategory: (v: unknown) => String(v),
};

function build(objects: powerbi.DataViewObjects = {}, width = 1000, height = 450, categories: string[] = MONTHS, measures = sampleMeasures()) {
    const m = transform(buildDataView(categories, measures, objects), deps);
    const scales = resolveScales(m.series);
    const layout = computeLayout({
        width, height, settings: m.settings,
        legendItems: m.series.map(s => ({ key: s.key, name: s.name, kind: s.kind, color: "#000", hidden: false })),
        categoryLabels: m.category.labels,
        categoryName: "Month",
        axes: planAxes(m.series, scales),
        seriesByKey: new Map(m.series.map(s => [s.key, s])),
        gridReference: gridReference(m.series, scales, m.settings.gridlines.reference),
        hasWarnings: false, locale: "en-US",
    });
    return { m, scales, layout };
}

describe("value axis visibility", () => {
    it("Column axis off removes only column axes and widens the plot", () => {
        const base = build().layout;
        const off = build({ columnAxis: { show: false } }).layout;
        expect(base.axes.filter(a => a.spec.kind === "column").length).toBe(2);
        expect(off.axes.filter(a => a.spec.kind === "column").length).toBe(0);
        expect(off.axes.filter(a => a.spec.kind === "line").length).toBe(3);
        expect(off.plot.w).toBeGreaterThan(base.plot.w);
        expect(off.droppedAxes).toBe(0); // hidden on purpose ≠ dropped for space
    });

    it("Line axis off removes only line axes", () => {
        const off = build({ lineAxis: { show: false } }).layout;
        expect(off.axes.every(a => a.spec.kind === "column")).toBe(true);
    });

    it("everything hidden: the plot uses the whole viewport", () => {
        const { layout } = build({ columnAxis: { show: false }, lineAxis: { show: false }, categoryAxis: { show: false }, legend: { show: false } }, 800, 400);
        expect(layout.axes.length).toBe(0);
        expect(layout.plot).toEqual({ x: 4, y: 4, w: 792, h: 392 });
    });

    it("hiding labels, ticks and titles shrinks the space reserved per axis", () => {
        const w = (o: powerbi.DataViewObjects) => build(o).layout.axes.find(a => a.spec.kind === "column")!.width;
        const full = w({});
        const noTitle = w({ columnAxis: { showTitle: false } });
        const noLabels = w({ columnAxis: { showTitle: false, showLabels: false } });
        const bare = w({ columnAxis: { showTitle: false, showLabels: false, showTicks: false } });
        expect(full).toBeGreaterThan(noTitle);
        expect(noTitle).toBeGreaterThan(noLabels);
        expect(noLabels).toBeGreaterThan(bare);
        expect(bare).toBeGreaterThan(0);
    });

    it("label density changes the number of ticks", () => {
        expect(tickCountFor(400, "high")).toBeGreaterThan(tickCountFor(400, "auto"));
        expect(tickCountFor(400, "low")).toBeLessThan(tickCountFor(400, "auto"));
        const low = build({ columnAxis: { density: "low" } }).layout.axes[0].ticks.length;
        const high = build({ columnAxis: { density: "high" } }).layout.axes[0].ticks.length;
        expect(high).toBeGreaterThan(low);
    });

    it("per-series axis title overrides the series name", () => {
        const ms = sampleMeasures();
        ms[0].objects = seriesObjects({ axisTitle: "Revenue (USD)" });
        const { layout } = build({}, 1000, 450, MONTHS, ms);
        expect(layout.axes[0].spec.title).toBe("Revenue (USD)");
        expect(layout.axes[1].spec.title).toBe("Sales Quantity");
    });
});

describe("internal scales are independent of visible axes", () => {
    it("resolved domains are identical whether axes are shown or hidden", () => {
        const shown = build();
        const hidden = build({ columnAxis: { show: false }, lineAxis: { show: false }, categoryAxis: { show: false } });
        for (const s of shown.m.series) {
            expect(hidden.scales.get(s.key)!.domain).toEqual(shown.scales.get(s.key)!.domain);
        }
    });

    it("gridlines follow an internal scale and remain when every axis is hidden", () => {
        const { layout, m, scales } = build({ columnAxis: { show: false }, lineAxis: { show: false } });
        expect(layout.grid).not.toBeNull();
        expect(layout.grid!.domain).toEqual(scales.get(m.series[0].key)!.domain);
        expect(layout.grid!.ticks.length).toBeGreaterThan(1);
    });

    it("gridline reference can be the line scale; gridlines can be turned off", () => {
        const line = build({ gridlines: { reference: "line" } });
        expect(line.layout.grid!.seriesKey.startsWith("line|")).toBe(true);
        expect(build({ gridlines: { show: false } }).layout.grid).toBeNull();
    });
});

describe("X-axis controls", () => {
    it("rotation can be forced to horizontal, 45° or vertical", () => {
        expect(build({ categoryAxis: { rotation: "0" } }, 300).layout.xAxis.angle).toBe(0);
        expect(build({ categoryAxis: { rotation: "45" } }, 1600).layout.xAxis.angle).toBe(45);
        expect(build({ categoryAxis: { rotation: "90" } }, 1600).layout.xAxis.angle).toBe(90);
    });

    it("forced horizontal labels are thinned instead of overlapping", () => {
        const long = MONTHS.map(mo => `${mo} – fiscal period`);
        const x = build({ categoryAxis: { rotation: "0" } }, 400, 450, long).layout.xAxis;
        expect(x.step).toBeGreaterThan(1);
    });

    it("label interval shows every Nth label", () => {
        expect(build({ categoryAxis: { labelInterval: 3 } }).layout.xAxis.step).toBe(3);
    });

    it("title uses the category field name unless text is set, and reserves height", () => {
        const plain = build().layout;
        const titled = build({ categoryAxis: { showTitle: true } }).layout;
        expect(titled.xAxis.titleText).toBe("Month");
        expect(titled.xAxis.titleY).not.toBeNull();
        expect(titled.plot.h).toBeLessThan(plain.plot.h);
        expect(build({ categoryAxis: { showTitle: true, titleText: "Fiscal month" } }).layout.xAxis.titleText).toBe("Fiscal month");
    });

    it("labels off keeps the axis line but frees the label height", () => {
        const on = build().layout;
        const off = build({ categoryAxis: { showLabels: false } }).layout;
        expect(off.xAxis.show).toBe(true);
        expect(off.xAxis.height).toBeLessThan(on.xAxis.height);
    });
});
