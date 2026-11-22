import { describe, expect, it } from "vitest";
import { transform, toNumberOrNull } from "../../src/data/dataTransform";
import { parseSeriesSettings, parseGlobalSettings } from "../../src/settings";
import { buildDataView, FakeSelectionId, MONTHS, sampleMeasures, seriesObjects } from "../fixtures/fakes";

const deps = {
    createCategoryId: (_c: unknown, i: number) => new FakeSelectionId(`cat:${i}`) as never,
    defaultColor: (q: string) => `color-of-${q}`,
    formatCategory: (v: unknown) => (v === null ? "(Blank)" : String(v)),
};

describe("dataTransform", () => {
    it("one column + one line series", () => {
        const dv = buildDataView(["A", "B"], [
            { name: "Sales", role: "columnValues", values: [1, 2] },
            { name: "Margin", role: "lineValues", values: [0.1, 0.2] },
        ]);
        const m = transform(dv, deps);
        expect(m.series.map(s => [s.name, s.kind])).toEqual([["Sales", "column"], ["Margin", "line"]]);
        expect(m.category.labels).toEqual(["A", "B"]);
        expect(m.category.identities.map(i => (i as unknown as FakeSelectionId).key)).toEqual(["cat:0", "cat:1"]);
    });

    it("multiple measures per well, columns ordered before lines, kindIndex per kind", () => {
        const dv = buildDataView(MONTHS, [
            { name: "L1", role: "lineValues", values: MONTHS.map(() => 1) },
            ...sampleMeasures(),
        ]);
        const m = transform(dv, deps);
        expect(m.series.filter(s => s.kind === "column").map(s => s.name)).toEqual(["Sales Amount", "Sales Quantity"]);
        expect(m.series.filter(s => s.kind === "line").map(s => s.name)).toEqual(["L1", "Profit Margin", "Average Basket Value", "Customer Count"]);
        expect(m.series.slice(0, 2).every(s => s.kind === "column")).toBe(true);
        expect(m.series.find(s => s.name === "Customer Count")!.kindIndex).toBe(3);
    });

    it("null, undefined, empty string and NaN become null (missing data)", () => {
        expect(toNumberOrNull(null)).toBeNull();
        expect(toNumberOrNull(undefined)).toBeNull();
        expect(toNumberOrNull("")).toBeNull();
        expect(toNumberOrNull(NaN)).toBeNull();
        expect(toNumberOrNull("12.5")).toBe(12.5);
        expect(toNumberOrNull(0)).toBe(0);
        expect(toNumberOrNull(-3)).toBe(-3);
        const dv = buildDataView(["A", "B", "C"], [{ name: "S", role: "columnValues", values: [1, null, NaN] }]);
        expect(transform(dv, deps).series[0].values).toEqual([1, null, null]);
    });

    it("tooltip-well measures are not series", () => {
        const dv = buildDataView(["A"], [
            { name: "S", role: "columnValues", values: [1] },
            { name: "Extra", role: "tooltips", values: [5] },
        ]);
        const m = transform(dv, deps);
        expect(m.series.length).toBe(1);
        expect(m.tooltipExtras.map(t => t.name)).toEqual(["Extra"]);
    });

    it("a measure in both wells yields one column and one line series with distinct keys", () => {
        const dv = buildDataView(["A"], [{ name: "S", role: ["columnValues", "lineValues"], values: [1] }]);
        const m = transform(dv, deps);
        expect(m.series.map(s => s.kind)).toEqual(["column", "line"]);
        expect(new Set(m.series.map(s => s.key)).size).toBe(2);
    });

    it("highlights are carried through", () => {
        const dv = buildDataView(["A", "B"], [{ name: "S", role: "columnValues", values: [10, 20], highlights: [5, null] }]);
        const m = transform(dv, deps);
        expect(m.hasHighlights).toBe(true);
        expect(m.series[0].highlights).toEqual([5, null]);
    });

    it("per-series objects come from the measure's metadata column", () => {
        const dv = buildDataView(["A"], [
            { name: "S", role: "columnValues", values: [1], objects: seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 500000000, color: { solid: { color: "#123456" } } }) },
            { name: "T", role: "columnValues", values: [1] },
        ]);
        const m = transform(dv, deps);
        expect(m.series[0].settings.range).toMatchObject({ mode: "manual", manualMin: 0, manualMax: 500000000 });
        expect(m.series[0].settings.color).toBe("#123456");
        expect(m.series[1].settings.range.mode).toBe("auto");
        expect(m.series[1].settings.color).toBe("color-of-Sum(Fact.T)");
    });

    it("no data view / no categorical → empty model", () => {
        expect(transform(undefined, deps).series).toEqual([]);
        expect(transform({ metadata: { columns: [] } }, deps).series).toEqual([]);
    });

    it("measures without a category produce a single (total) row", () => {
        const dv = buildDataView(null, [{ name: "S", role: "columnValues", values: [42] }]);
        const m = transform(dv, deps);
        expect(m.category.labels).toEqual([""]);
        expect(m.series[0].values).toEqual([42]);
    });
});

describe("settings parsing", () => {
    it("defaults differ for columns and lines", () => {
        const c = parseSeriesSettings(undefined, "column", "#111");
        const l = parseSeriesSettings(undefined, "line", "#222");
        expect(c.range.includeZero).toBe(true);
        expect(l.range.includeZero).toBe(false);
        expect(c.axisPosition).toBe("left");
        expect(l.axisPosition).toBe("right");
    });

    it("manual bounds are passed through untouched, even if invalid", () => {
        const s = parseSeriesSettings(seriesObjects({ rangeMode: "manual", rangeMin: 900, rangeMax: 100 }), "line", "#000");
        expect(s.range.manualMin).toBe(900);
        expect(s.range.manualMax).toBe(100);
    });

    it("unknown enum values fall back to defaults and numeric settings are clamped", () => {
        const s = parseSeriesSettings(seriesObjects({ rangeMode: "bogus", transparency: 250, markerSize: -4, displayUnits: "1000000" }), "line", "#000");
        expect(s.range.mode).toBe("auto");
        expect(s.transparency).toBe(100);
        expect(s.markerSize).toBe(1);
        expect(s.displayUnits).toBe(1e6);
    });

    it("global settings parse", () => {
        const g = parseGlobalSettings({ legend: { show: false, position: "bottom" }, gridlines: { show: false, thickness: 3, style: "dashed" }, columnAxis: { showLabels: false, density: "high" }, categoryAxis: { rotation: "90", labelInterval: 3 } });
        expect(g.legend.show).toBe(false);
        expect(g.legend.position).toBe("bottom");
        expect(g.gridlines).toMatchObject({ show: false, thickness: 3, style: "dashed" });
        expect(g.columnAxis).toMatchObject({ show: true, showLabels: false, density: "high" });
        expect(g.lineAxis.showLabels).toBe(true);
        expect(g.categoryAxis).toMatchObject({ rotation: "90", labelInterval: 3, showTitle: false });
        expect(g.categoryAxis.show).toBe(true);
    });
});
