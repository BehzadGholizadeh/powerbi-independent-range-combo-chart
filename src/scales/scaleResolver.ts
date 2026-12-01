/**
 * Turns per-series range results into final per-series domains (handling Independent, Shared by Type,
 * Unified, and per-series scale groups) and decides which value axes are drawn on which side. Pure.
 */
import { AxisSide, RangeConfig, RangeResult, ScaleGroupingSettings, SeriesKind, SeriesModel } from "../data/types";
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

/**
 * A VISIBLE axis: an optional view of one series' internal scale. Removing an AxisSpec never changes
 * how any series is positioned.
 */
export interface AxisSpec {
    /** key of the series whose scale the axis represents */
    seriesKey: string;
    /** kind of that series – selects the Column-axis or Line-axis formatting */
    kind: SeriesKind;
    side: AxisSide;
    title: string;
    color: string;
    domain: [number, number];
}

function countOutOfRange(values: ReadonlyArray<number | null>, lo: number, hi: number): { below: number; above: number } {
    let below = 0;
    let above = 0;
    for (const v of values) {
        if (v === null || !Number.isFinite(v)) continue;
        if (v < lo) below++;
        else if (v > hi) above++;
    }
    return { below, above };
}

function assignGroupRange(
    members: SeriesModel[],
    cfg: RangeConfig,
    groupId: number,
    tickHint: number,
    out: Map<string, ResolvedScale>,
): void {
    if (members.length === 0) return;
    const pooled: (number | null)[] = [];
    for (const m of members) {
        for (const v of m.values) pooled.push(v);
    }
    const r = computeRange(pooled, cfg, tickHint);
    const names = members.map(m => m.name);
    for (let i = 0; i < members.length; i++) {
        const m = members[i];
        const { below, above } = countOutOfRange(m.values, r.min, r.max);
        out.set(m.key, {
            key: m.key,
            domain: [r.min, r.max],
            // Attach group-level warnings once (on the first member) to avoid duplicate warning banners.
            range: { ...r, belowCount: below, aboveCount: above, warnings: i === 0 ? r.warnings : [] },
            scaleGroup: groupId,
            sharedWith: names,
        });
    }
}

export function resolveScales(
    visibleSeries: SeriesModel[],
    tickHint = 5,
    scaleGrouping?: ScaleGroupingSettings,
): Map<string, ResolvedScale> {
    const out = new Map<string, ResolvedScale>();
    const mode = scaleGrouping?.mode ?? "independent";

    if (mode === "sharedByType" && scaleGrouping) {
        assignGroupRange(visibleSeries.filter(s => s.kind === "column"), scaleGrouping.column, 1, tickHint, out);
        assignGroupRange(visibleSeries.filter(s => s.kind === "line"), scaleGrouping.line, 2, tickHint, out);
        return out;
    }

    if (mode === "unified" && scaleGrouping) {
        assignGroupRange(visibleSeries, scaleGrouping.unified, 3, tickHint, out);
        return out;
    }

    // Independent mode (default): per-series range + optional per-series manual scaleGroup.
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
            const { below, above } = countOutOfRange(m.values, lo, hi);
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
export function planAxes(
    visibleSeries: SeriesModel[],
    scales: Map<string, ResolvedScale>,
    scaleGrouping?: ScaleGroupingSettings,
): AxisSpec[] {
    const mode = scaleGrouping?.mode ?? "independent";
    const axes: AxisSpec[] = [];

    if (mode === "sharedByType" || mode === "unified") {
        // One axis per series kind (Column on left, Line on right) as long as at least one series of that
        // kind has showAxis enabled. Both kinds share the exact same domain in unified mode.
        for (const kind of ["column", "line"] as const) {
            const rep = visibleSeries.find(s => s.kind === kind && s.settings.showAxis);
            if (!rep) continue;
            const sc = scales.get(rep.key);
            if (!sc) continue;
            const kindNames = visibleSeries.filter(s => s.kind === kind).map(s => s.name);
            const fallbackTitle = mode === "unified"
                ? (kind === "column" ? "Column (Unified)" : "Line (Unified)")
                : kindNames.join(", ");
            axes.push({
                seriesKey: rep.key,
                kind: rep.kind,
                side: rep.settings.axisPosition,
                title: rep.settings.axisTitle.trim() || fallbackTitle,
                color: rep.settings.color,
                domain: sc.domain,
            });
        }
        return axes;
    }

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
            kind: s.kind,
            side: s.settings.axisPosition,
            title: s.settings.axisTitle.trim() || sc.sharedWith.join(", "),
            color: s.settings.color,
            domain: sc.domain,
        });
    }
    return axes;
}

/**
 * Internal scale that gridlines follow: the first visible series of the preferred kind (falling back to
 * any visible series). Independent of whether that series' axis is shown.
 */
export function gridReference(
    visibleSeries: SeriesModel[],
    scales: Map<string, ResolvedScale>,
    preferred: SeriesKind,
): { seriesKey: string; kind: SeriesKind; domain: [number, number] } | null {
    const s = visibleSeries.find(v => v.kind === preferred) ?? visibleSeries[0];
    const sc = s ? scales.get(s.key) : undefined;
    return s && sc ? { seriesKey: s.key, kind: s.kind, domain: sc.domain } : null;
}
