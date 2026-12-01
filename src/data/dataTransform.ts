/**
 * DataView → ChartModel. Pure: host-dependent pieces (selection ids, palette, formatting) are injected.
 *
 * Supports:
 *  A. Traditional – several measures in Column values / Line values; one series per measure.
 *  B. Independent Dynamic Legends – separate Column legend and/or Line legend roles:
 *     - Column legend splits only Column values (one Column series per item).
 *     - Line legend splits only Line values (one Line series per item).
 *     - Both can be active simultaneously with independent, disconnected selector tables.
 *     - A measure whose values are identical across all members of its legend is drawn once (traditional).
 *     - A (measure, member) pair with no values at all (e.g. SWITCH returning BLANK()) is skipped.
 */
import powerbi from "powerbi-visuals-api";
import { valueFormatter } from "powerbi-visuals-utils-formattingutils";
import { ChartModel, SeriesKind, SeriesModel, TooltipExtra } from "./types";
import { parseGlobalSettings, parseSeriesSettings } from "../settings";

export interface TransformDeps {
    createCategoryId(category: powerbi.DataViewCategoryColumn | powerbi.DataViewCategoryColumn[] | undefined, index: number): powerbi.visuals.ISelectionId;
    /** colorKey: the measure's queryName for traditional series, or `${kind}|${memberLabel}` for dynamic series */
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
        columnLegendName: null,
        lineLegendName: null,
    };
}

interface LegendMember {
    label: string;
    /** stable identity: the member value, not its position */
    id: string;
    objects: powerbi.DataViewObjects | undefined;
    selector: powerbi.data.Selector | null;
}

interface SeriesCandidate {
    member: LegendMember | null;
    values: (number | null)[];
    highlights: (number | null)[] | null;
    pointFormats?: (string | undefined)[] | null;
}

const sameArray = (a: (number | null)[] | null, b: (number | null)[] | null) =>
    a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]));

const hasAny = (c: SeriesCandidate) =>
    c.values.some(v => v !== null) || (c.highlights?.some(v => v !== null) ?? false);

const memberId = (raw: powerbi.PrimitiveValue | undefined): string =>
    raw === null || raw === undefined ? "∅" : raw instanceof Date ? `d:${raw.getTime()}` : String(raw);

function readPointFormat(col: powerbi.DataViewValueColumn | undefined, r: number): string | undefined {
    const raw = (col?.objects?.[r]?.general as { formatString?: unknown } | undefined)?.formatString;
    return typeof raw === "string" && raw.length > 0 ? raw : undefined;
}

function resolveCandidateFormats(
    pointFormats: (string | undefined)[] | null | undefined,
    colFormat: string | undefined,
): { formatString: string | undefined; pointFormatStrings: (string | undefined)[] | null } {
    if (!pointFormats) return { formatString: colFormat, pointFormatStrings: null };
    const distinct = new Set<string>();
    let first: string | undefined;
    for (const f of pointFormats) {
        if (f) {
            if (!first) first = f;
            distinct.add(f);
        }
    }
    if (distinct.size === 0) return { formatString: colFormat, pointFormatStrings: null };
    if (distinct.size === 1) return { formatString: first, pointFormatStrings: null };
    return { formatString: first ?? colFormat, pointFormatStrings: pointFormats };
}

function collapseCandidates(candidates: SeriesCandidate[], xCount: number): SeriesCandidate {
    const values = new Array<number | null>(xCount).fill(null);
    let hasHl = false;
    const highlights = new Array<number | null>(xCount).fill(null);
    let hasFmt = false;
    const pointFormats = new Array<string | undefined>(xCount);
    for (let i = 0; i < xCount; i++) {
        for (const c of candidates) {
            if (values[i] === null && c.values[i] !== null) values[i] = c.values[i];
            if (!pointFormats[i] && c.pointFormats?.[i]) {
                hasFmt = true;
                pointFormats[i] = c.pointFormats[i];
            }
            if (c.highlights) {
                hasHl = true;
                if (highlights[i] === null && c.highlights[i] !== null) highlights[i] = c.highlights[i];
            }
        }
    }
    return { member: null, values, highlights: hasHl ? highlights : null, pointFormats: hasFmt ? pointFormats : null };
}

export function transform(dataView: powerbi.DataView | undefined, deps: TransformDeps): ChartModel {
    const categorical = dataView?.categorical;
    if (!dataView || !categorical) return emptyModel(dataView);

    const categories = categorical.categories ?? [];
    const colLegendCat = categories.find(c => c.source.roles?.["columnLegend"]);
    const roleCats = categories.filter(c => c.source.roles?.["category"]);
    const catCols = roleCats.length ? roleCats : (!colLegendCat && categories[0] ? [categories[0]] : []);
    const leafCat = catCols.length ? catCols[catCols.length - 1] : undefined;

    const valueCols = categorical.values ?? ([] as unknown as powerbi.DataViewValueColumns);
    const rawRowCount = leafCat
        ? leafCat.values.length
        : colLegendCat
            ? colLegendCat.values.length
            : (valueCols.length > 0 ? valueCols[0].values.length : 0);

    // ---- Deduplicate X-axis categories & collect Column Legend members when colLegendCat is present
    const rawValues: powerbi.PrimitiveValue[] = [];
    const labels: string[] = [];
    const identities: powerbi.visuals.ISelectionId[] = [];
    const rowsByX: number[][] = [];
    const xIndexByKey = new Map<string, number>();

    const formatRowLabel = (r: number) =>
        catCols.length === 0
            ? ""
            : catCols.length === 1
                ? deps.formatCategory(catCols[0].values[r], catCols[0].source)
                : catCols.map(c => deps.formatCategory(c.values[r], c.source)).join(" · ");

    const rowXKey = (r: number) =>
        catCols.length === 0 ? "__single" : catCols.map(c => memberId(c.values[r])).join("|");

    interface ColCatMember {
        member: LegendMember;
        rowByX: Map<number, number>;
    }
    const colCatMembers: ColCatMember[] = [];
    const colCatMemberById = new Map<string, ColCatMember>();

    if (colLegendCat) {
        for (let r = 0; r < rawRowCount; r++) {
            const rawX = leafCat ? leafCat.values[r] : null;
            const xKey = rowXKey(r);
            let xIdx = xIndexByKey.get(xKey);
            if (xIdx === undefined) {
                xIdx = labels.length;
                xIndexByKey.set(xKey, xIdx);
                rawValues.push(rawX);
                labels.push(formatRowLabel(r));
                identities.push(deps.createCategoryId(catCols.length <= 1 ? catCols[0] : catCols, r));
                rowsByX.push([]);
            }
            rowsByX[xIdx].push(r);

            const rawMem = colLegendCat.values[r];
            const id = memberId(rawMem);
            let cm = colCatMemberById.get(id);
            if (!cm) {
                const label = deps.formatCategory(rawMem ?? null, colLegendCat.source);
                cm = {
                    member: {
                        id,
                        label,
                        objects: colLegendCat.objects?.[r],
                        selector: deps.createCategoryId(colLegendCat, r).getSelector(),
                    },
                    rowByX: new Map<number, number>(),
                };
                colCatMemberById.set(id, cm);
                colCatMembers.push(cm);
            }
            if (!cm.rowByX.has(xIdx)) cm.rowByX.set(xIdx, r);
        }
    } else {
        for (let i = 0; i < rawRowCount; i++) {
            const raw = leafCat ? leafCat.values[i] : null;
            rawValues.push(raw);
            labels.push(formatRowLabel(i));
            identities.push(deps.createCategoryId(catCols.length <= 1 ? catCols[0] : catCols, i));
            rowsByX.push([i]);
        }
    }
    const xCount = labels.length;

    // ---- Identify grouped values role (columnLegend or lineLegend)
    const groupSource = valueCols.source;
    const grouped = groupSource && typeof valueCols.grouped === "function" ? valueCols.grouped() : null;
    const groupRoles = groupSource?.roles ?? {};
    const groupRole: "columnLegend" | "lineLegend" | null = !grouped
        ? null
        : groupRoles["columnLegend"]
            ? "columnLegend"
            : groupRoles["lineLegend"]
                ? "lineLegend"
                : colLegendCat ? "lineLegend" : "lineLegend";

    interface GroupEntry {
        member: LegendMember;
        colsByQuery: Map<string, powerbi.DataViewValueColumn>;
    }
    const groupEntries: GroupEntry[] = [];
    interface MeasureMeta {
        source: powerbi.DataViewMetadataColumn;
        queryName: string;
    }
    const measureList: MeasureMeta[] = [];
    const seenMeasures = new Set<string>();
    const ungroupedByQuery = new Map<string, powerbi.DataViewValueColumn>();

    const registerMeasure = (col: powerbi.DataViewValueColumn, fallbackIdx: number): string => {
        const qn = col.source.queryName ?? `measure-${fallbackIdx}`;
        if (!seenMeasures.has(qn)) {
            seenMeasures.add(qn);
            measureList.push({ source: col.source, queryName: qn });
        }
        return qn;
    };

    if (grouped) {
        grouped.forEach((group, gi) => {
            const raw = group.name as powerbi.PrimitiveValue;
            const label = deps.formatCategory(raw ?? null, groupSource);
            const member: LegendMember = {
                label,
                id: memberId(raw),
                objects: group.objects,
                selector: deps.createSeriesId ? deps.createSeriesId(valueCols, group).getSelector() : null,
            };
            const colsByQuery = new Map<string, powerbi.DataViewValueColumn>();
            group.values.forEach((col, ci) => {
                const qn = registerMeasure(col, gi * 1000 + ci);
                colsByQuery.set(qn, col);
            });
            groupEntries.push({ member, colsByQuery });
        });
    } else {
        for (let c = 0; c < valueCols.length; c++) {
            const col = valueCols[c];
            const qn = registerMeasure(col, c);
            ungroupedByQuery.set(qn, col);
        }
    }

    // ---- Helpers to read values for a measure along X-axis categories
    const readForGroupAtX = (col: powerbi.DataViewValueColumn | undefined, xIdx: number): { val: number | null; hl: number | null; hasHl: boolean; fmt: string | undefined } => {
        if (!col) return { val: null, hl: null, hasHl: false, fmt: undefined };
        const rows = rowsByX[xIdx];
        let val: number | null = null;
        let hl: number | null = null;
        let fmt: string | undefined;
        const hasHl = !!col.highlights;
        for (const r of rows) {
            if (val === null) val = toNumberOrNull(col.values[r]);
            if (fmt === undefined) fmt = readPointFormat(col, r);
            if (hasHl && hl === null) hl = toNumberOrNull(col.highlights![r]);
            if (val !== null && fmt !== undefined && (!hasHl || hl !== null)) break;
        }
        return { val, hl, hasHl, fmt };
    };

    const readGroupCandidate = (qn: string, g: GroupEntry): SeriesCandidate => {
        const col = g.colsByQuery.get(qn);
        const values = new Array<number | null>(xCount);
        const hasHl = !!col?.highlights;
        const highlights = hasHl ? new Array<number | null>(xCount) : null;
        let hasFmt = false;
        const pointFormats = new Array<string | undefined>(xCount);
        for (let x = 0; x < xCount; x++) {
            const res = readForGroupAtX(col, x);
            values[x] = res.val;
            if (highlights) highlights[x] = res.hl;
            if (res.fmt) {
                hasFmt = true;
                pointFormats[x] = res.fmt;
            }
        }
        return { member: g.member, values, highlights, pointFormats: hasFmt ? pointFormats : null };
    };

    const readColCatCandidate = (qn: string, cm: ColCatMember): SeriesCandidate => {
        const cols: powerbi.DataViewValueColumn[] = grouped
            ? groupEntries.map(g => g.colsByQuery.get(qn)).filter((c): c is powerbi.DataViewValueColumn => !!c)
            : (ungroupedByQuery.get(qn) ? [ungroupedByQuery.get(qn)!] : []);
        const values = new Array<number | null>(xCount).fill(null);
        const hasHl = cols.some(c => !!c.highlights);
        const highlights = hasHl ? new Array<number | null>(xCount).fill(null) : null;
        let hasFmt = false;
        const pointFormats = new Array<string | undefined>(xCount);
        for (let x = 0; x < xCount; x++) {
            const r = cm.rowByX.get(x);
            if (r === undefined) continue;
            for (const c of cols) {
                if (values[x] === null) values[x] = toNumberOrNull(c.values[r]);
                if (!pointFormats[x]) {
                    const pf = readPointFormat(c, r);
                    if (pf) {
                        hasFmt = true;
                        pointFormats[x] = pf;
                    }
                }
                if (highlights && c.highlights && highlights[x] === null) highlights[x] = toNumberOrNull(c.highlights[r]);
                if (values[x] !== null && pointFormats[x] && (!highlights || highlights[x] !== null)) break;
            }
        }
        return { member: cm.member, values, highlights, pointFormats: hasFmt ? pointFormats : null };
    };

    const readUngroupedCandidate = (qn: string): SeriesCandidate => {
        const col = ungroupedByQuery.get(qn);
        const values = Array.from({ length: xCount }, (_, x) => toNumberOrNull(col?.values[x]));
        const highlights = col?.highlights ? Array.from({ length: xCount }, (_, x) => toNumberOrNull(col.highlights![x])) : null;
        let hasFmt = false;
        const pointFormats = col?.objects ? Array.from({ length: xCount }, (_, x) => {
            const pf = readPointFormat(col, x);
            if (pf) hasFmt = true;
            return pf;
        }) : null;
        return { member: null, values, highlights, pointFormats: hasFmt ? pointFormats : null };
    };

    // ---- Build series
    const metaColumns = dataView.metadata?.columns ?? [];
    const metaObjects = (src: powerbi.DataViewMetadataColumn) =>
        src.objects ?? metaColumns.find(m => m.queryName === src.queryName)?.objects;

    const series: SeriesModel[] = [];
    const tooltipExtras: TooltipExtra[] = [];
    const kindCounters: Record<SeriesKind, number> = { column: 0, line: 0 };
    let hasHighlights = false;
    const measureName = new Map<SeriesModel, string>();

    const splitCandidates = (candidates: SeriesCandidate[], hasLegendForKind: boolean): { cells: SeriesCandidate[]; split: boolean } => {
        if (!hasLegendForKind || candidates.length === 0) {
            return { cells: candidates.length ? [collapseCandidates(candidates, xCount)] : [], split: false };
        }
        const first = candidates[0];
        const independent = candidates.length >= 2
            && candidates.every(c => sameArray(c.values, first.values) && sameArray(c.highlights, first.highlights));
        if (independent) return { cells: [first], split: false };
        return { cells: candidates.filter(hasAny), split: true };
    };

    for (const m of measureList) {
        const src = m.source;
        const roles = src.roles ?? {};
        const queryName = m.queryName;
        const kinds: SeriesKind[] = [];
        if (roles["columnValues"]) kinds.push("column");
        if (roles["lineValues"]) kinds.push("line");

        for (const kind of kinds) {
            let candidates: SeriesCandidate[];
            let hasLegendForKind = false;

            if (kind === "column") {
                if (colLegendCat) {
                    hasLegendForKind = true;
                    candidates = colCatMembers.map(cm => readColCatCandidate(queryName, cm));
                } else if (groupRole === "columnLegend") {
                    hasLegendForKind = true;
                    candidates = groupEntries.map(g => readGroupCandidate(queryName, g));
                } else if (grouped) {
                    hasLegendForKind = false;
                    candidates = groupEntries.map(g => readGroupCandidate(queryName, g));
                } else {
                    candidates = [readUngroupedCandidate(queryName)];
                }
            } else {
                if (groupRole === "lineLegend") {
                    hasLegendForKind = true;
                    candidates = groupEntries.map(g => readGroupCandidate(queryName, g));
                } else if (grouped) {
                    hasLegendForKind = false;
                    candidates = groupEntries.map(g => readGroupCandidate(queryName, g));
                } else {
                    candidates = [readUngroupedCandidate(queryName)];
                }
            }

            const { cells, split } = splitCandidates(candidates, hasLegendForKind);
            if (cells.some(c => c.highlights)) hasHighlights = true;

            for (const cell of cells) {
                const kindIndex = kindCounters[kind]++;
                const member = split ? cell.member : null;
                const objects = member ? (member.objects ?? metaObjects(src)) : metaObjects(src);
                const colorKey = member ? `${kind}|${member.label}` : queryName;
                const colFmt = valueFormatter.getFormatStringByColumn(src) ?? src.format;
                const { formatString, pointFormatStrings } = resolveCandidateFormats(cell.pointFormats, colFmt);
                const s: SeriesModel = {
                    key: member ? `${kind}|${queryName}|m:${member.id}` : `${kind}|${queryName}`,
                    queryName,
                    name: member ? member.label : src.displayName,
                    kind,
                    kindIndex,
                    values: cell.values,
                    highlights: cell.highlights,
                    formatString,
                    pointFormatStrings,
                    settings: parseSeriesSettings(objects, kind, deps.defaultColor(colorKey, kind, kindIndex)),
                    legendMember: member ? member.id : null,
                    selector: member && member.selector ? member.selector : { metadata: queryName },
                    settingsKey: member ? `${kind}|m:${member.id}` : `q:${queryName}`,
                };
                series.push(s);
                measureName.set(s, src.displayName);
            }
        }

        if (roles["tooltips"]) {
            if (grouped) {
                const candidates = groupEntries.map(g => readGroupCandidate(queryName, g));
                const { cells, split } = splitCandidates(candidates, true);
                for (const cell of cells) {
                    tooltipExtras.push({
                        name: split && cell.member ? `${src.displayName} (${cell.member.label})` : src.displayName,
                        values: cell.values,
                        formatString: src.format,
                    });
                }
            } else {
                const c = readUngroupedCandidate(queryName);
                tooltipExtras.push({ name: src.displayName, values: c.values, formatString: src.format });
            }
        }
    }

    disambiguateNames(series, measureName);

    // Columns first, then lines (stable within kind) – drawing order: columns under lines.
    series.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "column" ? -1 : 1));

    return {
        category: {
            labels,
            rawValues,
            identities,
            displayName: catCols.map(c => c.source.displayName).filter(Boolean).join(" / "),
        },
        series,
        tooltipExtras,
        settings: parseGlobalSettings(dataView.metadata?.objects),
        hasHighlights,
        columnLegendName: colLegendCat
            ? colLegendCat.source.displayName
            : groupRole === "columnLegend" && groupSource
                ? groupSource.displayName
                : null,
        lineLegendName: groupRole === "lineLegend" && groupSource ? groupSource.displayName : null,
    };
}

/**
 * Two dynamic measures split by the same legend produce series with the same member name; add the measure name
 * so the legend, tooltip and format pane stay unambiguous.
 */
function disambiguateNames(series: SeriesModel[], measureName: Map<SeriesModel, string>): void {
    const count = new Map<string, number>();
    for (const s of series) count.set(`${s.kind}|${s.name}`, (count.get(`${s.kind}|${s.name}`) ?? 0) + 1);
    for (const s of series) {
        if (s.legendMember !== null && (count.get(`${s.kind}|${s.name}`) ?? 0) > 1) {
            s.name = `${s.name} · ${measureName.get(s) ?? s.queryName}`;
        }
    }
}
