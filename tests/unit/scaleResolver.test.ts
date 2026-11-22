import { describe, expect, it } from "vitest";
import { transform } from "../../src/data/dataTransform";
import { planAxes, resolveScales } from "../../src/scales/scaleResolver";
import { buildDataView, FakeSelectionId, MONTHS, sampleMeasures, seriesObjects } from "../fixtures/fakes";

const deps = {
    createCategoryId: (_c: unknown, i: number) => new FakeSelectionId(`cat:${i}`) as never,
    defaultColor: () => "#000",
    formatCategory: (v: unknown) => String(v),
};

describe("independent scales", () => {
    it("every series gets its own domain sized to its own magnitude", () => {
        const m = transform(buildDataView(MONTHS, sampleMeasures()), deps);
        const scales = resolveScales(m.series);
        const dom = (n: string) => scales.get(m.series.find(s => s.name === n)!.key)!.domain;
        // Sales amount in hundreds of millions, quantity in tens of thousands, margin in tens
        expect(dom("Sales Amount")[1]).toBeGreaterThanOrEqual(500e6);
        expect(dom("Sales Amount")[1]).toBeLessThan(1e9);
        expect(dom("Sales Quantity")[1]).toBeGreaterThanOrEqual(50000);
        expect(dom("Sales Quantity")[1]).toBeLessThan(100000);
        expect(dom("Profit Margin")[1]).toBeLessThanOrEqual(30);
        expect(dom("Average Basket Value")[0]).toBeGreaterThan(500000); // lines don't include zero by default
        expect(dom("Customer Count")[1]).toBeLessThan(2000);
        // all five domains are distinct
        expect(new Set(m.series.map(s => scales.get(s.key)!.domain.join(","))).size).toBe(5);
    });

    it("the example table from the spec: each series uses its own manual range", () => {
        const measures = sampleMeasures();
        const ranges: Record<string, [number, number]> = {
            "Sales Amount": [0, 500000000],
            "Sales Quantity": [0, 50000],
            "Profit Margin": [0, 100],
            "Average Basket Value": [0, 2000000],
        };
        for (const ms of measures) {
            const r = ranges[ms.name];
            if (r) ms.objects = seriesObjects({ rangeMode: "manual", rangeMin: r[0], rangeMax: r[1] });
        }
        const m = transform(buildDataView(MONTHS, measures), deps);
        const scales = resolveScales(m.series);
        for (const s of m.series) {
            const expected = ranges[s.name];
            if (expected) expect(scales.get(s.key)!.domain).toEqual(expected);
        }
        // Customer Count stays auto and independent
        const cc = m.series.find(s => s.name === "Customer Count")!;
        expect(scales.get(cc.key)!.range.manualMinApplied).toBe(false);
    });

    it("changing one series' range never changes another series' range", () => {
        const base = sampleMeasures();
        const m1 = transform(buildDataView(MONTHS, base), deps);
        const before = resolveScales(m1.series);
        const changed = sampleMeasures();
        changed[0].objects = seriesObjects({ rangeMode: "manual", rangeMin: -1e9, rangeMax: 1e10 });
        const m2 = transform(buildDataView(MONTHS, changed), deps);
        const after = resolveScales(m2.series);
        for (const s of m2.series.slice(1)) expect(after.get(s.key)!.domain).toEqual(before.get(s.key)!.domain);
        expect(after.get(m2.series[0].key)!.domain).toEqual([-1e9, 1e10]);
    });

    it("scale groups (opt-in) share the union of member ranges", () => {
        const dv = buildDataView(["A", "B"], [
            { name: "Actual", role: "columnValues", values: [10, 80], objects: seriesObjects({ scaleGroup: 1 }) },
            { name: "Target", role: "lineValues", values: [50, 120], objects: seriesObjects({ scaleGroup: 1 }) },
            { name: "Other", role: "lineValues", values: [1, 2] },
        ]);
        const m = transform(dv, deps);
        const sc = resolveScales(m.series);
        const [a, t, o] = m.series.map(s => sc.get(s.key)!);
        expect(a.domain).toEqual(t.domain);
        expect(a.domain[0]).toBe(0);
        expect(a.domain[1]).toBeGreaterThanOrEqual(120);
        expect(o.domain).not.toEqual(a.domain);
        expect(a.sharedWith).toEqual(["Actual", "Target"]);
        const axes = planAxes(m.series, sc);
        expect(axes.length).toBe(2); // one for the group, one for "Other"
        expect(axes[0].title).toBe("Actual, Target");
    });

    it("hidden series are excluded and do not influence others", () => {
        const m = transform(buildDataView(MONTHS, sampleMeasures()), deps);
        const all = resolveScales(m.series);
        const visible = m.series.filter(s => s.name !== "Sales Amount");
        const some = resolveScales(visible);
        expect(some.size).toBe(4);
        for (const s of visible) expect(some.get(s.key)!.domain).toEqual(all.get(s.key)!.domain);
    });

    it("axis plan honours showAxis and side", () => {
        const dv = buildDataView(["A"], [
            { name: "C", role: "columnValues", values: [1] },
            { name: "L", role: "lineValues", values: [1], objects: seriesObjects({ axisPosition: "left" }) },
            { name: "N", role: "lineValues", values: [1], objects: seriesObjects({ showAxis: false }) },
        ]);
        const m = transform(dv, deps);
        const axes = planAxes(m.series, resolveScales(m.series));
        expect(axes.map(a => [a.title, a.side])).toEqual([["C", "left"], ["L", "left"]]);
    });
});
