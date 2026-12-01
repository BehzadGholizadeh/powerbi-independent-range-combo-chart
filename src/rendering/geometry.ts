/**
 * Pure geometry per series (plot-relative coordinates, y grows downward, plot height = h).
 * Each series is mapped through ITS OWN linear scale built from its resolved domain.
 */
import { scaleLinear, ScaleBand, ScaleLinear } from "d3-scale";
import { SeriesModel } from "../data/types";
import { classify, columnBaseline, RangePosition } from "../scales/rangeEngine";

export interface Pt { x: number; y: number }

export function seriesScale(domain: [number, number], plotH: number): ScaleLinear<number, number> {
    return scaleLinear().domain(domain).range([plotH, 0]);
}

export interface ColumnBar {
    index: number;
    x: number;
    w: number;
    y: number;
    h: number;
    value: number;
    position: RangePosition;
    /** highlighted part (only when the data view carries highlights) */
    hl: { y: number; h: number } | null;
}

export function columnGeometry(
    s: SeriesModel,
    domain: [number, number],
    xBand: ScaleBand<number>,
    offset: number,
    barWidth: number,
    plotH: number,
): ColumnBar[] {
    const [min, max] = domain;
    const y = seriesScale(domain, plotH);
    const base = columnBaseline(min, max);
    const y0 = y(base);
    const clampV = (v: number) => Math.min(max, Math.max(min, v));
    const bars: ColumnBar[] = [];
    for (let i = 0; i < s.values.length; i++) {
        const v = s.values[i];
        if (v === null) continue;
        const position = classify(v, min, max);
        if (position !== "inside" && s.settings.outOfRange === "hide") continue;
        const y1 = y(clampV(v));
        let hl: ColumnBar["hl"] = null;
        if (s.highlights) {
            const hv = s.highlights[i];
            if (hv !== null && hv !== undefined) {
                const hy = y(clampV(hv));
                hl = { y: Math.min(y0, hy), h: Math.abs(hy - y0) };
            } else {
                hl = { y: y0, h: 0 };
            }
        }
        bars.push({
            index: i,
            x: (xBand(i) ?? 0) + offset,
            w: barWidth,
            y: Math.min(y0, y1),
            h: Math.abs(y1 - y0),
            value: v,
            position,
            hl,
        });
    }
    return bars;
}

export interface LinePoint { index: number; x: number; y: number; value: number; position: RangePosition }

export interface LineGeometry {
    /** all non-null points (y may lie outside [0,h] for out-of-range values) */
    points: LinePoint[];
    /** polylines already clipped to the plot band */
    paths: Pt[][];
}

/** Clip a segment to ymin ≤ y ≤ ymax (Liang–Barsky restricted to the y axis). */
export function clipSegmentY(a: Pt, b: Pt, ymin: number, ymax: number): [Pt, Pt, number, number] | null {
    let t0 = 0;
    let t1 = 1;
    const dy = b.y - a.y;
    const checks: [number, number][] = [[-dy, a.y - ymin], [dy, ymax - a.y]];
    for (const [p, q] of checks) {
        if (p === 0) {
            if (q < 0) return null;
        } else {
            const r = q / p;
            if (p < 0) {
                if (r > t1) return null;
                if (r > t0) t0 = r;
            } else {
                if (r < t0) return null;
                if (r < t1) t1 = r;
            }
        }
    }
    const lerp = (t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + dy * t });
    return [lerp(t0), lerp(t1), t0, t1];
}

export function lineGeometry(
    s: SeriesModel,
    domain: [number, number],
    xBand: ScaleBand<number>,
    plotH: number,
    valuesOverride?: (number | null)[],
): LineGeometry {
    const [min, max] = domain;
    const y = seriesScale(domain, plotH);
    const half = xBand.bandwidth() / 2;
    const srcValues = valuesOverride ?? s.values;
    const points: LinePoint[] = [];
    for (let i = 0; i < srcValues.length; i++) {
        const v = srcValues[i];
        if (v === null) continue;
        points.push({ index: i, x: (xBand(i) ?? 0) + half, y: y(v), value: v, position: classify(v, min, max) });
    }

    // Build runs of consecutive drawable points.
    const hide = s.settings.outOfRange === "hide";
    const connect = s.settings.blanks === "connect";
    const runs: Pt[][] = [];
    let run: Pt[] = [];
    let prevIndex = -2;
    for (const p of points) {
        const drawable = !(hide && p.position !== "inside");
        const contiguous = connect || p.index === prevIndex + 1;
        if (!drawable) {
            if (!connect) {
                if (run.length) runs.push(run);
                run = [];
            }
            continue; // with "connect", hidden points are skipped like blanks
        }
        if (!contiguous && run.length) {
            runs.push(run);
            run = [];
        }
        run.push({ x: p.x, y: p.y });
        prevIndex = p.index;
    }
    if (run.length) runs.push(run);

    // Geometric clipping to the plot band so out-of-range values cannot produce huge coordinates.
    const paths: Pt[][] = [];
    for (const r of runs) {
        let current: Pt[] = [];
        for (let k = 0; k + 1 < r.length; k++) {
            const c = clipSegmentY(r[k], r[k + 1], 0, plotH);
            if (!c) {
                if (current.length) paths.push(current);
                current = [];
                continue;
            }
            const [a, b, t0, t1] = c;
            if (current.length === 0 || t0 > 0) {
                if (current.length) paths.push(current);
                current = [a];
            }
            current.push(b);
            if (t1 < 1) {
                paths.push(current);
                current = [];
            }
        }
        if (current.length > 1) paths.push(current);
    }
    return { points, paths: paths.filter(p => p.length > 1) };
}

/** Show every `step`-th label so labels of width `labelWidth` do not overlap in bands of `band` px. */
export function labelStep(labelWidth: number, band: number): number {
    if (band <= 0) return Number.MAX_SAFE_INTEGER;
    return Math.max(1, Math.ceil((labelWidth + 4) / band));
}
