import { describe, expect, it } from "vitest";
import { classify, columnBaseline, computeRange, dataExtent } from "../../src/scales/rangeEngine";
import { RangeConfig } from "../../src/data/types";

const auto = (o: Partial<RangeConfig> = {}): RangeConfig => ({
    mode: "auto", manualMin: null, manualMax: null, includeZero: false, paddingPercent: 0, nice: false, ...o,
});

describe("dataExtent", () => {
    it("ignores null, undefined, NaN and Infinity", () => {
        expect(dataExtent([null, 3, undefined, NaN, -2, Infinity, 7])).toEqual([-2, 7]);
    });
    it("returns null when there is no finite value", () => {
        expect(dataExtent([null, NaN])).toBeNull();
        expect(dataExtent([])).toBeNull();
    });
});

describe("computeRange – auto mode", () => {
    it("tight range = exact data extent", () => {
        const r = computeRange([10, 20, 15], auto());
        expect([r.min, r.max]).toEqual([10, 20]);
        expect(r.dataMin).toBe(10);
        expect(r.dataMax).toBe(20);
        expect(r.warnings).toEqual([]);
    });

    it("padding expands both auto sides by % of span", () => {
        const r = computeRange([10, 20], auto({ paddingPercent: 10 }));
        expect(r.min).toBeCloseTo(9);
        expect(r.max).toBeCloseTo(21);
    });

    it("padding never invents negative values for non-negative data", () => {
        const r = computeRange([1, 100], auto({ paddingPercent: 10 }));
        expect(r.min).toBe(0);
        expect(r.max).toBeCloseTo(109.9);
    });

    it("padding never invents positive values for non-positive data", () => {
        const r = computeRange([-100, -1], auto({ paddingPercent: 10 }));
        expect(r.max).toBe(0);
    });

    it("include zero anchors at 0 and does not pad the zero side", () => {
        const r = computeRange([50, 80], auto({ includeZero: true, paddingPercent: 10 }));
        expect(r.min).toBe(0);
        expect(r.max).toBeCloseTo(88);
    });

    it("include zero with all-negative data puts 0 at the top", () => {
        const r = computeRange([-80, -50], auto({ includeZero: true, paddingPercent: 10 }));
        expect(r.max).toBe(0);
        expect(r.min).toBeCloseTo(-88);
    });

    it("mixed negative and positive values", () => {
        const r = computeRange([-30, 70], auto({ includeZero: true, nice: true }));
        expect(r.min).toBeLessThanOrEqual(-30);
        expect(r.max).toBeGreaterThanOrEqual(70);
        expect(r.min).toBeLessThan(0);
    });

    it("nice rounding extends outward", () => {
        const r = computeRange([3, 97], auto({ nice: true }));
        expect(r.min).toBe(0);
        expect(r.max).toBe(100);
    });

    it("single distinct non-zero value opens a ±10% window", () => {
        const r = computeRange([50, 50, 50], auto());
        expect(r.min).toBeCloseTo(45);
        expect(r.max).toBeCloseTo(55);
    });

    it("all zeros gives [0, 1]", () => {
        const r = computeRange([0, 0], auto({ includeZero: true }));
        expect([r.min, r.max]).toEqual([0, 1]);
    });

    it("no data gives a neutral [0, 1]", () => {
        const r = computeRange([null, null], auto());
        expect([r.min, r.max]).toEqual([0, 1]);
        expect(r.dataMin).toBeNull();
    });

    it("handles very large and very small magnitudes", () => {
        const big = computeRange([1e9, 5e9], auto({ includeZero: true, nice: true }));
        expect(big.min).toBe(0);
        expect(big.max).toBeGreaterThanOrEqual(5e9);
        const small = computeRange([0.0011, 0.0019], auto({ nice: true }));
        expect(small.min).toBeLessThanOrEqual(0.0011);
        expect(small.max).toBeGreaterThanOrEqual(0.0019);
        expect(small.max - small.min).toBeLessThan(0.01);
    });
});

describe("computeRange – manual mode", () => {
    it("uses user values exactly (no padding, no nice, no zero)", () => {
        const r = computeRange([10, 20], { mode: "manual", manualMin: 3.7, manualMax: 41.3, includeZero: true, paddingPercent: 50, nice: true });
        expect([r.min, r.max]).toEqual([3.7, 41.3]);
        expect(r.manualMinApplied).toBe(true);
        expect(r.manualMaxApplied).toBe(true);
    });

    it("counts values outside the manual range without changing the range", () => {
        const r = computeRange([-5, 0, 50, 100, 150, null], { ...auto(), mode: "manual", manualMin: 0, manualMax: 100 });
        expect([r.min, r.max]).toEqual([0, 100]);
        expect(r.belowCount).toBe(1);
        expect(r.aboveCount).toBe(1);
    });

    it("invalid manual range (min >= max) is NOT altered: falls back to auto with a warning", () => {
        const r = computeRange([10, 20], { ...auto(), mode: "manual", manualMin: 100, manualMax: 50 });
        expect([r.min, r.max]).toEqual([10, 20]);
        expect(r.manualMinApplied).toBe(false);
        expect(r.warnings.length).toBe(1);
        expect(r.warnings[0]).toContain("100");
        expect(r.warnings[0]).toContain("50");
    });

    it("min == max is also rejected with a warning", () => {
        const r = computeRange([10, 20], { ...auto(), mode: "manual", manualMin: 5, manualMax: 5 });
        expect(r.warnings.length).toBe(1);
    });

    it("empty manual bounds behave as auto", () => {
        const r = computeRange([10, 20], { ...auto(), mode: "manual", manualMin: null, manualMax: 30 });
        expect(r.min).toBe(10);
        expect(r.max).toBe(30);
        expect(r.manualMinApplied).toBe(false);
        expect(r.manualMaxApplied).toBe(true);
    });

    it("manual min only: max stays automatic and is padded relative to the fixed min", () => {
        const r = computeRange([10, 20], { ...auto({ paddingPercent: 10 }), mode: "manualMin", manualMin: 0, manualMax: 999 });
        expect(r.min).toBe(0);
        expect(r.max).toBeCloseTo(22); // span 0..20, +10%
        expect(r.manualMaxApplied).toBe(false); // manualMax ignored in this mode
    });

    it("manual max only: min stays automatic", () => {
        const r = computeRange([10, 20], { ...auto(), mode: "manualMax", manualMin: -999, manualMax: 100 });
        expect(r.min).toBe(10);
        expect(r.max).toBe(100);
    });

    it("manual min above all data still yields a valid range and warns", () => {
        const r = computeRange([1, 2, 3], { ...auto(), mode: "manualMin", manualMin: 10, manualMax: null });
        expect(r.min).toBe(10);
        expect(r.max).toBeGreaterThan(10);
        expect(r.belowCount).toBe(3);
        expect(r.warnings[0]).toContain("below the manual minimum");
    });

    it("manual max below all data still yields a valid range and warns", () => {
        const r = computeRange([50, 60], { ...auto(), mode: "manualMax", manualMin: null, manualMax: 10 });
        expect(r.max).toBe(10);
        expect(r.min).toBeLessThan(10);
        expect(r.aboveCount).toBe(2);
    });

    it("nice rounding is applied to the auto side only", () => {
        const r = computeRange([3, 97], { ...auto({ nice: true }), mode: "manualMin", manualMin: 2.5 });
        expect(r.min).toBe(2.5);
        expect(r.max).toBe(100);
    });
});

describe("helpers", () => {
    it("columnBaseline clamps zero into the domain", () => {
        expect(columnBaseline(0, 10)).toBe(0);
        expect(columnBaseline(-5, 10)).toBe(0);
        expect(columnBaseline(100, 200)).toBe(100);
        expect(columnBaseline(-200, -100)).toBe(-100);
    });
    it("classify", () => {
        expect(classify(5, 0, 10)).toBe("inside");
        expect(classify(0, 0, 10)).toBe("inside");
        expect(classify(-1, 0, 10)).toBe("below");
        expect(classify(11, 0, 10)).toBe("above");
    });
});
