import { describe, expect, it } from "vitest";
import { scaleBand } from "d3-scale";
import { clipSegmentY, columnGeometry, labelStep, lineGeometry } from "../../src/rendering/geometry";
import { defaultSeriesSettings } from "../../src/settings";
import { SeriesModel, SeriesSettings } from "../../src/data/types";

function series(kind: "column" | "line", values: (number | null)[], patch: Partial<SeriesSettings> = {}, highlights: (number | null)[] | null = null): SeriesModel {
    return {
        key: `${kind}|x`, queryName: "x", name: "x", kind, kindIndex: 0, values, highlights, formatString: undefined,
        settings: { ...defaultSeriesSettings(kind, "#000"), ...patch },
    };
}
const band = (n: number, w = 100) => scaleBand<number>().domain(Array.from({ length: n }, (_, i) => i)).range([0, w]);
const H = 100;

describe("column geometry", () => {
    it("positive values grow up from the zero baseline", () => {
        const bars = columnGeometry(series("column", [50, 100]), [0, 100], band(2), 0, 10, H);
        expect(bars[0]).toMatchObject({ y: 50, h: 50 });
        expect(bars[1]).toMatchObject({ y: 0, h: 100 });
    });

    it("negative values grow down from zero", () => {
        const bars = columnGeometry(series("column", [-50, 50]), [-100, 100], band(2), 0, 10, H);
        expect(bars[0]).toMatchObject({ y: 50, h: 25 }); // zero at y=50, -50 at y=75
        expect(bars[1]).toMatchObject({ y: 25, h: 25 });
    });

    it("zero values give zero-height bars; nulls give no bar", () => {
        const bars = columnGeometry(series("column", [0, null, 10]), [0, 10], band(3), 0, 10, H);
        expect(bars.map(b => b.index)).toEqual([0, 2]);
        expect(bars[0].h).toBe(0);
    });

    it("positive-only manual range (100–200): baseline is the domain minimum", () => {
        const bars = columnGeometry(series("column", [150]), [100, 200], band(1), 0, 10, H);
        expect(bars[0]).toMatchObject({ y: 50, h: 50 });
    });

    it("clip mode: out-of-range bars are clamped to the edge and flagged", () => {
        const bars = columnGeometry(series("column", [150, -20, 50], { outOfRange: "clip" }), [0, 100], band(3), 0, 10, H);
        expect(bars[0]).toMatchObject({ position: "above", y: 0, h: 100 });
        expect(bars[1]).toMatchObject({ position: "below", h: 0 });
        expect(bars[2].position).toBe("inside");
    });

    it("hide mode: out-of-range bars are omitted", () => {
        const bars = columnGeometry(series("column", [150, -20, 50], { outOfRange: "hide" }), [0, 100], band(3), 0, 10, H);
        expect(bars.map(b => b.index)).toEqual([2]);
    });

    it("highlights produce a highlighted part", () => {
        const bars = columnGeometry(series("column", [100, 100], {}, [50, null]), [0, 100], band(2), 0, 10, H);
        expect(bars[0].hl).toEqual({ y: 50, h: 50 });
        expect(bars[1].hl).toEqual({ y: 100, h: 0 });
    });
});

describe("line geometry", () => {
    it("same values on different domains land at different heights (independent scales)", () => {
        const a = lineGeometry(series("line", [50]), [0, 100], band(1), H);
        const b = lineGeometry(series("line", [50]), [0, 1000], band(1), H);
        expect(a.points[0].y).toBe(50);
        expect(b.points[0].y).toBe(95);
    });

    it("blanks leave gaps by default", () => {
        const g = lineGeometry(series("line", [1, 2, null, 4, 5]), [0, 10], band(5), H);
        expect(g.paths.length).toBe(2);
        expect(g.paths.map(p => p.length)).toEqual([2, 2]);
    });

    it("blanks can be connected", () => {
        const g = lineGeometry(series("line", [1, 2, null, 4, 5], { blanks: "connect" }), [0, 10], band(5), H);
        expect(g.paths.length).toBe(1);
        expect(g.paths[0].length).toBe(4);
    });

    it("isolated single point produces no path (marker only)", () => {
        const g = lineGeometry(series("line", [null, 3, null]), [0, 10], band(3), H);
        expect(g.paths.length).toBe(0);
        expect(g.points.length).toBe(1);
    });

    it("clip mode: the polyline is geometrically clipped at the plot edge", () => {
        const g = lineGeometry(series("line", [50, 150, 50], { outOfRange: "clip" }), [0, 100], band(3, 300), H);
        // goes up, leaves through the top, comes back → two pieces, all y within [0, H]
        expect(g.paths.length).toBe(2);
        for (const p of g.paths) for (const pt of p) {
            expect(pt.y).toBeGreaterThanOrEqual(-1e-9);
            expect(pt.y).toBeLessThanOrEqual(H + 1e-9);
        }
        expect(g.paths[0][1].y).toBeCloseTo(0);
        expect(g.points[1].position).toBe("above");
    });

    it("clip mode with an extreme outlier never yields huge coordinates", () => {
        const g = lineGeometry(series("line", [1, 1e15, 1]), [0, 10], band(3), H);
        for (const p of g.paths) for (const pt of p) expect(Math.abs(pt.y)).toBeLessThanOrEqual(H);
    });

    it("hide mode: out-of-range points break the line", () => {
        const g = lineGeometry(series("line", [5, 6, 150, 7, 8], { outOfRange: "hide" }), [0, 100], band(5), H);
        expect(g.paths.length).toBe(2);
    });

    it("clipSegmentY", () => {
        expect(clipSegmentY({ x: 0, y: 50 }, { x: 10, y: 60 }, 0, 100)).toEqual([{ x: 0, y: 50 }, { x: 10, y: 60 }, 0, 1]);
        expect(clipSegmentY({ x: 0, y: -10 }, { x: 10, y: -20 }, 0, 100)).toBeNull();
        const c = clipSegmentY({ x: 0, y: 50 }, { x: 10, y: -50 }, 0, 100)!;
        expect(c[1]).toEqual({ x: 5, y: 0 });
    });
});

describe("labelStep", () => {
    it("thins labels when bands are narrower than labels", () => {
        expect(labelStep(20, 50)).toBe(1);
        expect(labelStep(36, 10)).toBe(4);
        expect(labelStep(10, 0)).toBe(Number.MAX_SAFE_INTEGER);
    });
});
