/**
 * DataView → ChartModel. Pure: host-dependent pieces (selection ids, palette, formatting) are injected.
 */
import powerbi from "powerbi-visuals-api";
import { ChartModel, SeriesKind, SeriesModel, TooltipExtra } from "./types";
import { parseGlobalSettings, parseSeriesSettings } from "../settings";

export interface TransformDeps {
    createCategoryId(category: powerbi.DataViewCategoryColumn | undefined, index: number): powerbi.visuals.ISelectionId;
    defaultColor(queryName: string, kind: SeriesKind, kindIndex: number): string;
    formatCategory(value: powerbi.PrimitiveValue, column: powerbi.DataViewMetadataColumn | undefined): string;
}

export function toNumberOrNull(v: powerbi.PrimitiveValue | undefined): number | null {
    if (v === null || v === undefined || v === "") return null;
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v === "boolean") return null;
    if (v instanceof Date) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

export function emptyModel(dataView?: powerbi.DataView): ChartModel {
    return {
        category: { labels: [], rawValues: [], identities: [], displayName: "" },
        series: [],
        tooltipExtras: [],
        settings: parseGlobalSettings(dataView?.metadata?.objects),
        hasHighlights: false,
    };
}

export function transform(dataView: powerbi.DataView | undefined, deps: TransformDeps): ChartModel {
    const categorical = dataView?.categorical;
    if (!dataView || !categorical) return emptyModel(dataView);

    const catCol = categorical.categories?.[0];
    const valueCols = categorical.values ?? ([] as unknown as powerbi.DataViewValueColumns);

    let rowCount: number;
    if (catCol) rowCount = catCol.values.length;
    else rowCount = valueCols.length > 0 ? valueCols[0].values.length : 0;

    const rawValues: powerbi.PrimitiveValue[] = [];
    const labels: string[] = [];
    const identities: powerbi.visuals.ISelectionId[] = [];
    for (let i = 0; i < rowCount; i++) {
        const raw = catCol ? catCol.values[i] : null;
        rawValues.push(raw);
        labels.push(catCol ? deps.formatCategory(raw, catCol.source) : "");
        identities.push(deps.createCategoryId(catCol, i));
    }

    const series: SeriesModel[] = [];
    const tooltipExtras: TooltipExtra[] = [];
    const kindCounters: Record<SeriesKind, number> = { column: 0, line: 0 };
    let hasHighlights = false;

    const metaColumns = dataView.metadata?.columns ?? [];

    for (let c = 0; c < valueCols.length; c++) {
        const col = valueCols[c];
        const src = col.source;
        const roles = src.roles ?? {};
        const values = Array.from({ length: rowCount }, (_, i) => toNumberOrNull(col.values[i]));
        const highlights = col.highlights
            ? Array.from({ length: rowCount }, (_, i) => toNumberOrNull(col.highlights![i]))
            : null;
        if (highlights) hasHighlights = true;

        const objects = src.objects ?? metaColumns.find(m => m.queryName === src.queryName)?.objects;

        const kinds: SeriesKind[] = [];
        if (roles["columnValues"]) kinds.push("column");
        if (roles["lineValues"]) kinds.push("line");

        for (const kind of kinds) {
            const kindIndex = kindCounters[kind]++;
            const queryName = src.queryName ?? `${kind}-${c}`;
            series.push({
                key: `${kind}|${queryName}`,
                queryName,
                name: src.displayName,
                kind,
                kindIndex,
                values,
                highlights,
                formatString: src.format,
                settings: parseSeriesSettings(objects, kind, deps.defaultColor(queryName, kind, kindIndex)),
            });
        }
        if (roles["tooltips"]) {
            tooltipExtras.push({ name: src.displayName, values, formatString: src.format });
        }
    }

    // Columns first, then lines (stable within kind) – drawing order: columns under lines.
    series.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "column" ? -1 : 1));

    return {
        category: { labels, rawValues, identities, displayName: catCol?.source.displayName ?? "" },
        series,
        tooltipExtras,
        settings: parseGlobalSettings(dataView.metadata?.objects),
        hasHighlights,
    };
}
