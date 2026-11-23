/**
 * DataView → ChartModel. Pure: host-dependent pieces (selection ids, palette, formatting) are injected.
 *
 * Two ways to get several series:
 *
 *  A. Traditional – several measures in Column values / Line values; one series per measure.
 *  B. Dynamic     – a field in Legend. Power BI evaluates every measure once per legend member (each member is its
 *                   own filter context, so e.g. a SWITCH(SELECTEDVALUE(...)) measure returns that member's metric).
 *                   The data view arrives grouped by member; this module turns each (measure, member) into a series.
 *
 * In B, a measure whose values are identical for every member does not depend on the legend (e.g. a normal
 * measure next to a dynamic one, with a disconnected selector table) and is drawn once, as a traditional series.
 * A (measure, member) pair with no values at all is skipped – that is how one dynamic measure can feed only
 * some members (SWITCH returning BLANK() for the others).
 */
import powerbi from "powerbi-visuals-api";
import { ChartModel, SeriesKind, SeriesModel, TooltipExtra } from "./types";
import { parseGlobalSettings, parseSeriesSettings } from "../settings";

export interface TransformDeps {
    createCategoryId(category: powerbi.DataViewCategoryColumn | undefined, index: number): powerbi.visuals.ISelectionId;
    /** colorKey: the measure's queryName for traditional series, the legend member label for dynamic series */
    defaultColor(colorKey: string, kind: SeriesKind, kindIndex: number): string;
    formatCategory(value: powerbi.PrimitiveValue, column: powerbi.DataViewMetadataColumn | undefined): string;
    /** Selection id of one legend member (used as the format-pane selector of its series). Optional for tests. */
    createSeriesId?(values: powerbi.DataViewValueColumns, group: powerbi.DataViewValueColumnGroup): powerbi.visuals.ISelectionId;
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
        legendName: null,
    };
}

/** One value column of one legend member (or of the ungrouped data view). */
interface Cell {
    member: LegendMember | null;
    values: (number | null)[];
    highlights: (number | null)[] | null;
}
interface LegendMember {
    label: string;
    /** stable identity: the member value, not its position */
    id: string;
    group: powerbi.DataViewValueColumnGroup;
}
interface MeasureColumns {
    source: powerbi.DataViewMetadataColumn;
    cells: Cell[];
}

const sameArray = (a: (number | null)[] | null, b: (number | null)[] | null) =>
    a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]));
const hasAny = (c: Cell) => c.values.some(v => v !== null) || (c.highlights?.some(v => v !== null) ?? false);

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

    const readCell = (col: powerbi.DataViewValueColumn, member: LegendMember | null): Cell => ({
        member,
        values: Array.from({ length: rowCount }, (_, i) => toNumberOrNull(col.values[i])),
        highlights: col.highlights ? Array.from({ length: rowCount }, (_, i) => toNumberOrNull(col.highlights![i])) : null,
    });

    // ---- collect measure columns, grouped by legend member when a Legend field is present
    const legendSource = valueCols.source;
    const grouped = legendSource && typeof valueCols.grouped === "function" ? valueCols.grouped() : null;
    const measures: MeasureColumns[] = [];
    const byQuery = new Map<string, MeasureColumns>();
    const addCell = (col: powerbi.DataViewValueColumn, member: LegendMember | null, fallbackIndex: number) => {
        const qn = col.source.queryName ?? `measure-${fallbackIndex}`;
        let m = byQuery.get(qn);
        if (!m) {
            m = { source: col.source, cells: [] };
            byQuery.set(qn, m);
            measures.push(m);
        }
        m.cells.push(readCell(col, member));
    };

    if (grouped) {
        grouped.forEach((group, gi) => {
            const raw = group.name as powerbi.PrimitiveValue;
            const label = deps.formatCategory(raw ?? null, legendSource);
            const member: LegendMember = { label, id: raw === null || raw === undefined ? "∅" : String(raw), group };
            group.values.forEach((col, ci) => addCell(col, member, gi * 1000 + ci));
        });
    } else {
        for (let c = 0; c < valueCols.length; c++) addCell(valueCols[c], null, c);
    }

    // ---- build series
    const metaColumns = dataView.metadata?.columns ?? [];
    const metaObjects = (src: powerbi.DataViewMetadataColumn) =>
        src.objects ?? metaColumns.find(m => m.queryName === src.queryName)?.objects;

    const series: SeriesModel[] = [];
    const tooltipExtras: TooltipExtra[] = [];
    const kindCounters: Record<SeriesKind, number> = { column: 0, line: 0 };
    let hasHighlights = false;
    const measureName = new Map<SeriesModel, string>();

    for (const m of measures) {
        const src = m.source;
        const roles = src.roles ?? {};
        const queryName = src.queryName ?? src.displayName;
        const kinds: SeriesKind[] = [];
        if (roles["columnValues"]) kinds.push("column");
        if (roles["lineValues"]) kinds.push("line");

        // A measure is "split" by the legend unless every member returns exactly the same values.
        const first = m.cells[0];
        // With a single legend item there is nothing to compare, so the measure is treated as varying by item.
        const independent = m.cells.length >= 2 && m.cells.every(c => sameArray(c.values, first.values) && sameArray(c.highlights, first.highlights));
        const split = !!grouped && !independent;
        const cells = split ? m.cells.filter(hasAny) : [first];
        if (cells.some(c => c.highlights)) hasHighlights = true;

        for (const kind of kinds) {
            for (const cell of cells) {
                const kindIndex = kindCounters[kind]++;
                const member = split ? cell.member : null;
                const objects = member ? member.group.objects : metaObjects(src);
                const colorKey = member ? member.label : queryName;
                const s: SeriesModel = {
                    key: member ? `${kind}|${queryName}|m:${member.id}` : `${kind}|${queryName}`,
                    queryName,
                    name: member ? member.label : src.displayName,
                    kind,
                    kindIndex,
                    values: cell.values,
                    highlights: cell.highlights,
                    formatString: src.format,
                    settings: parseSeriesSettings(objects, kind, deps.defaultColor(colorKey, kind, kindIndex)),
                    legendMember: member ? member.id : null,
                    selector: member && deps.createSeriesId
                        ? deps.createSeriesId(valueCols, member.group).getSelector()
                        : { metadata: queryName },
                    settingsKey: member ? `m:${member.id}` : `q:${queryName}`,
                };
                series.push(s);
                measureName.set(s, src.displayName);
            }
        }
        if (roles["tooltips"]) {
            for (const cell of cells) {
                tooltipExtras.push({
                    name: split && cell.member ? `${src.displayName} (${cell.member.label})` : src.displayName,
                    values: cell.values,
                    formatString: src.format,
                });
            }
        }
    }

    disambiguateNames(series, measureName);

    // Columns first, then lines (stable within kind) – drawing order: columns under lines.
    series.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "column" ? -1 : 1));

    return {
        category: { labels, rawValues, identities, displayName: catCol?.source.displayName ?? "" },
        series,
        tooltipExtras,
        settings: parseGlobalSettings(dataView.metadata?.objects),
        hasHighlights,
        legendName: legendSource ? legendSource.displayName : null,
    };
}

/**
 * Two dynamic measures split by the same legend produce series with the same member name; add the measure name
 * so the legend, tooltip and format pane stay unambiguous.
 */
function disambiguateNames(series: SeriesModel[], measureName: Map<SeriesModel, string>): void {
    const count = new Map<string, number>();
    for (const s of series) count.set(s.name, (count.get(s.name) ?? 0) + 1);
    for (const s of series) {
        if (s.legendMember !== null && (count.get(s.name) ?? 0) > 1) {
            s.name = `${s.name} · ${measureName.get(s) ?? s.queryName}`;
        }
    }
}
