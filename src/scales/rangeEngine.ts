/**
 * Range engine – computes the display range (domain) of ONE series.
 *
 * Pure: no DOM, no Power BI host. Every series gets its own call, which is what makes the
 * scales independent. See docs/ARCHITECTURE.md §3 for the rules implemented here.
 */
import { scaleLinear } from "d3-scale";
import { RangeConfig, RangeResult } from "../data/types";

export function isFiniteNumber(v: unknown): v is number {
    return typeof v === "number" && Number.isFinite(v);
}

export function dataExtent(values: ReadonlyArray<number | null | undefined>): [number, number] | null {
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of values) {
        if (!isFiniteNumber(v)) continue;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
    }
    return lo === Infinity ? null : [lo, hi];
}

function fmt(n: number): string {
    // Locale-neutral, short representation for warning texts.
    return Number.isInteger(n) ? n.toString() : Number(n.toPrecision(6)).toString();
}

/** Step used to open up a degenerate (zero-width) range around a value. */
function degenerateStep(value: number, dataSpan: number): number {
    if (dataSpan > 0) return dataSpan;
    if (value !== 0) return Math.abs(value) * 0.1;
    return 1;
}

export function computeRange(
    values: ReadonlyArray<number | null | undefined>,
    cfg: RangeConfig,
    tickHint = 5,
): RangeResult {
    const warnings: string[] = [];
    const extent = dataExtent(values);
    const dataMin = extent ? extent[0] : null;
    const dataMax = extent ? extent[1] : null;

    const wantsManualMin = cfg.mode === "manual" || cfg.mode === "manualMin";
    const wantsManualMax = cfg.mode === "manual" || cfg.mode === "manualMax";

    let fixedMin: number | null = wantsManualMin && isFiniteNumber(cfg.manualMin) ? cfg.manualMin : null;
    let fixedMax: number | null = wantsManualMax && isFiniteNumber(cfg.manualMax) ? cfg.manualMax : null;

    // An empty manual bound is not a user value: it behaves as "auto" (the Format pane pre-fills the
    // box with that automatic value, so what the user sees and what is drawn stay consistent).

    if (fixedMin !== null && fixedMax !== null && !(fixedMin < fixedMax)) {
        // Do NOT silently swap/alter user values: ignore them and say so.
        warnings.push(
            `Manual minimum (${fmt(fixedMin)}) must be less than manual maximum (${fmt(fixedMax)}) – the automatic range is shown instead.`,
        );
        fixedMin = null;
        fixedMax = null;
    }

    let lo: number;
    let hi: number;

    if (fixedMin !== null && fixedMax !== null) {
        lo = fixedMin;
        hi = fixedMax;
    } else {
        const dataSpan = extent ? extent[1] - extent[0] : 0;

        // 1. start from the data (or a neutral default when there is no data)
        if (extent) {
            lo = extent[0];
            hi = extent[1];
        } else {
            lo = 0;
            hi = 1;
        }
        // 2. zero inclusion (only meaningful for auto sides, but computing it on both is harmless
        //    because fixed sides are overwritten in step 3)
        if (cfg.includeZero) {
            lo = Math.min(lo, 0);
            hi = Math.max(hi, 0);
        }
        const loTouchesZero = cfg.includeZero && lo === 0;
        const hiTouchesZero = cfg.includeZero && hi === 0;
        const dataNonNegative = extent ? extent[0] >= 0 : true;
        const dataNonPositive = extent ? extent[1] <= 0 : false;

        // 3. apply the single fixed side
        if (fixedMin !== null) lo = fixedMin;
        if (fixedMax !== null) hi = fixedMax;

        // 4. resolve degenerate / inverted ranges on the AUTO side only
        if (!(lo < hi)) {
            if (fixedMin !== null) {
                if (extent && extent[1] < fixedMin) warnings.push("All values are below the manual minimum.");
                hi = fixedMin + degenerateStep(fixedMin, dataSpan);
            } else if (fixedMax !== null) {
                if (extent && extent[0] > fixedMax) warnings.push("All values are above the manual maximum.");
                lo = fixedMax - degenerateStep(fixedMax, dataSpan);
            } else {
                // both auto, single distinct value
                const step = degenerateStep(lo, 0);
                if (lo === 0) {
                    hi = 1;
                } else {
                    lo -= step;
                    hi += step;
                }
            }
        }

        // 5. padding on auto sides
        const p = Math.max(0, cfg.paddingPercent) / 100;
        if (p > 0) {
            const span = hi - lo;
            if (fixedMin === null && !loTouchesZero) {
                const padded = lo - span * p;
                lo = dataNonNegative && lo >= 0 && padded < 0 ? 0 : padded; // never invent negatives
            }
            if (fixedMax === null && !hiTouchesZero) {
                const padded = hi + span * p;
                hi = dataNonPositive && hi <= 0 && padded > 0 ? 0 : padded;
            }
        }

        // 6. nice rounding on auto sides
        if (cfg.nice) {
            const [nLo, nHi] = scaleLinear().domain([lo, hi]).nice(tickHint).domain();
            if (fixedMin === null) lo = nLo;
            if (fixedMax === null) hi = nHi;
        }
    }

    let belowCount = 0;
    let aboveCount = 0;
    for (const v of values) {
        if (!isFiniteNumber(v)) continue;
        if (v < lo) belowCount++;
        else if (v > hi) aboveCount++;
    }

    return {
        min: lo,
        max: hi,
        dataMin,
        dataMax,
        manualMinApplied: fixedMin !== null,
        manualMaxApplied: fixedMax !== null,
        belowCount,
        aboveCount,
        warnings,
    };
}

/** Value at which a column starts: 0 if inside the domain, otherwise the nearest domain edge. */
export function columnBaseline(min: number, max: number): number {
    if (min > 0) return min;
    if (max < 0) return max;
    return 0;
}

export type RangePosition = "inside" | "below" | "above";

export function classify(value: number, min: number, max: number): RangePosition {
    if (value < min) return "below";
    if (value > max) return "above";
    return "inside";
}
