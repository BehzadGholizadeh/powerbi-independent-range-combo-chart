/**
 * Turns per-series range results into final per-series domains (handling optional scale groups)
 * and decides which value axes are drawn on which side. Pure.
 */
import { RangeResult, SeriesModel, AxisSide } from "../data/types";
import { computeRange } from "./rangeEngine";

export interface ResolvedScale {
    key: string;
    domain: [number, number];
    range: RangeResult;
    /** non-zero when the domain is shared with other series */
    scaleGroup: number;
    /** names of all series that share this domain (incl. itself) */
    sharedWith: string[];
}

export interface AxisSpec {
    /** key of the series whose scale the axis represents */
    seriesKey: string;
    side: AxisSide;
    title: string;
    color: string;
    domain: [number, number];
}

export function resolveScales(visibleSeries: SeriesModel[], tickHint = 5): Map<string, ResolvedScale> {
    const out = new Map<string, ResolvedScale>();
    for (const s of visibleSeries) {
        const r = computeRange(s.values, s.settings.range, tickHint);
        out.set(s.key, { key: s.key, domain: [r.min, r.max], range: r, scaleGroup: 0, sharedWith: [s.name] });
    }

    const groups = new Map<number, SeriesModel[]>();
    for (const s of visibleSeries) {
        const g = s.settings.scaleGroup;
        if (!g) continue;
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g)!.push(s);
    }

    for (const [g, members] of groups) {
        if (members.length < 2) continue; // a group of one is just an independent scale
        let lo = Infinity;
        let hi = -Infinity;
        for (const m of members) {
            const d = out.get(m.key)!.domain;
            lo = Math.min(lo, d[0]);
            hi = Math.max(hi, d[1]);
        }
        const names = members.map(m => m.name);
        for (const m of members) {
            const prev = out.get(m.key)!;
            // recount out-of-range values against the shared domain
            let below = 0;
            let above = 0;
            for (const v of m.values) {
                if (v === null || !Number.isFinite(v)) continue;
                if (v < lo) below++;
                else if (v > hi) above++;
            }
            out.set(m.key, {
                ...prev,
                domain: [lo, hi],
                range: { ...prev.range, belowCount: below, aboveCount: above },
                scaleGroup: g,
                sharedWith: names,
            });
        }
    }
    return out;
}

/** Axis list in drawing order per side (index 0 = closest to the plot). */
export function planAxes(visibleSeries: SeriesModel[], scales: Map<string, ResolvedScale>): AxisSpec[] {
    const axes: AxisSpec[] = [];
    const seenGroups = new Set<number>();
    for (const s of visibleSeries) {
        if (!s.settings.showAxis) continue;
        const sc = scales.get(s.key);
        if (!sc) continue;
        if (sc.scaleGroup) {
            if (seenGroups.has(sc.scaleGroup)) continue; // one axis per shared group
            seenGroups.add(sc.scaleGroup);
        }
        axes.push({
            seriesKey: s.key,
            side: s.settings.axisPosition,
            title: sc.sharedWith.join(", "),
            color: s.settings.color,
            domain: sc.domain,
        });
    }
    return axes;
}
