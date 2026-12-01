/* DataView builders shared by unit tests and the browser harness (no vitest imports). */
import powerbi from "powerbi-visuals-api";

export type Role = "columnValues" | "lineValues" | "tooltips";

export interface MeasureSpec {
    name: string;
    role: Role | Role[];
    values: (number | null)[];
    highlights?: (number | null)[];
    format?: string;
    pointFormats?: (string | undefined)[];
    objects?: powerbi.DataViewObjects;
    queryName?: string;
}

export function buildDataView(
    categories: powerbi.PrimitiveValue[] | null,
    measures: MeasureSpec[],
    globalObjects?: powerbi.DataViewObjects,
    categoryFormat?: string,
): powerbi.DataView {
    const catSource: powerbi.DataViewMetadataColumn = {
        displayName: "Month", queryName: "Dates.Month", roles: { category: true }, index: 0, format: categoryFormat,
    };
    const metaColumns: powerbi.DataViewMetadataColumn[] = categories ? [catSource] : [];
    const values = measures.map((m, i) => {
        const roles: { [r: string]: boolean } = {};
        for (const r of Array.isArray(m.role) ? m.role : [m.role]) roles[r] = true;
        const source: powerbi.DataViewMetadataColumn = {
            displayName: m.name,
            queryName: m.queryName ?? `Sum(Fact.${m.name.replace(/\s/g, "")})`,
            roles, index: i + 1, isMeasure: true, format: m.format, objects: m.objects,
        };
        metaColumns.push(source);
        const col: powerbi.DataViewValueColumn = { source, values: m.values };
        if (m.pointFormats) col.objects = m.pointFormats.map(f => (f ? { general: { formatString: f } } : {}));
        if (m.highlights) col.highlights = m.highlights;
        return col;
    }) as unknown as powerbi.DataViewValueColumns;

    const categorical: powerbi.DataViewCategorical = { values };
    if (categories) {
        categorical.categories = [{ source: catSource, values: categories, identity: categories.map(() => ({}) as powerbi.DataViewScopeIdentity) }];
    }
    return { metadata: { columns: metaColumns, objects: globalObjects }, categorical };
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Business-like sample with very different magnitudes. */
export function sampleMeasures(): MeasureSpec[] {
    return [
        { name: "Sales Amount", role: "columnValues", format: "\$#,0", values: [320e6, 410e6, 380e6, 450e6, 290e6, 500e6, 470e6, 330e6, 360e6, 420e6, 480e6, 495e6] },
        { name: "Sales Quantity", role: "columnValues", format: "#,0", values: [21000, 32000, 28000, 41000, 19000, 50000, 45000, 23000, 27000, 36000, 44000, 48000] },
        { name: "Profit Margin", role: "lineValues", format: "0.0", values: [12.5, 18.1, 15.2, 22.4, 9.8, 25.0, 21.3, 11.4, 14.0, 19.7, 23.5, 24.1] },
        { name: "Average Basket Value", role: "lineValues", format: "#,0", values: [1.2e6, 1.5e6, 1.4e6, 1.7e6, 1.1e6, 1.9e6, 1.8e6, 1.25e6, 1.35e6, 1.6e6, 1.75e6, 1.85e6] },
        { name: "Customer Count", role: "lineValues", format: "#,0", values: [800, 950, 900, 1100, 700, 1250, 1180, 820, 880, 1020, 1150, 1210] },
    ];
}

export function seriesObjects(props: Record<string, unknown>): powerbi.DataViewObjects {
    return { series: props as powerbi.DataViewObject };
}

// ---------------------------------------------------------------- Legend (dynamic series) data views

/** One measure evaluated for every legend member: values[member] (missing member = all blank). */
export interface GroupedMeasureSpec {
    name: string;
    role: Role | Role[];
    format?: string;
    formatByMember?: Record<string, string>;
    queryName?: string;
    byMember: Record<string, (number | null)[]>;
    highlightsByMember?: Record<string, (number | null)[]>;
}

/**
 * Builds a categorical data view grouped by a Legend field, shaped like Power BI's output for
 * `values: { group: { by: "legend", select: [...] } }`: a flat value-column array with `source` (the legend
 * column), `grouped()` returning one group per member, and every measure repeated in each group.
 * `memberObjects` simulates format-pane settings persisted on a member's identity.
 */
export function buildGroupedDataView(
    categories: powerbi.PrimitiveValue[],
    members: string[],
    measures: GroupedMeasureSpec[],
    opts: {
        legendName?: string;
        legendRole?: "columnLegend" | "lineLegend";
        globalObjects?: powerbi.DataViewObjects;
        memberObjects?: Record<string, powerbi.DataViewObjects>;
    } = {},
): powerbi.DataView {
    const inferredRole = opts.legendRole
        ?? (measures.every(m => (Array.isArray(m.role) ? m.role : [m.role]).every(r => r === "columnValues"))
            ? "columnLegend"
            : "lineLegend");
    const catSource: powerbi.DataViewMetadataColumn = { displayName: "Month", queryName: "Dates.Month", roles: { category: true }, index: 0 };
    const legendSource: powerbi.DataViewMetadataColumn = {
        displayName: opts.legendName ?? "Indicator",
        queryName: inferredRole === "columnLegend" ? "Column Metric Selector.Indicator" : "Line Metric Selector.Indicator",
        roles: { [inferredRole]: true },
        index: 1,
    };
    const metaColumns: powerbi.DataViewMetadataColumn[] = [catSource, legendSource];
    const flat: powerbi.DataViewValueColumn[] = [];
    const groups: powerbi.DataViewValueColumnGroup[] = members.map(member => {
        const cols = measures.map((m, i) => {
            const roles: { [r: string]: boolean } = {};
            for (const r of Array.isArray(m.role) ? m.role : [m.role]) roles[r] = true;
            const source: powerbi.DataViewMetadataColumn = {
                displayName: m.name,
                queryName: m.queryName ?? `Measures.${m.name.replace(/\s/g, "")}`,
                roles, index: i + 2, isMeasure: true, format: m.format, groupName: member,
            };
            const values = m.byMember[member] ?? categories.map(() => null);
            const col: powerbi.DataViewValueColumn = { source, values };
            if (m.formatByMember) {
                col.objects = rowRef.map(({ cm }) => {
                    const key = isCol ? (cm ?? "∅") : lKey;
                    const fmt = m.formatByMember![key];
                    return fmt ? { general: { formatString: fmt } } : {};
                });
            }
            if (m.formatByMember?.[member]) {
                col.objects = values.map(() => ({ general: { formatString: m.formatByMember![member] } }));
            }
            const hl = m.highlightsByMember?.[member];
            if (hl) col.highlights = hl;
            flat.push(col);
            return col;
        });
        return {
            name: member,
            identity: { key: `member:${member}` } as unknown as powerbi.visuals.CustomVisualOpaqueIdentity,
            objects: opts.memberObjects?.[member],
            values: cols,
        } as powerbi.DataViewValueColumnGroup;
    });
    for (const m of measures) {
        metaColumns.push({ displayName: m.name, queryName: m.queryName ?? `Measures.${m.name.replace(/\s/g, "")}`, isMeasure: true, index: metaColumns.length });
    }
    const values = flat as unknown as powerbi.DataViewValueColumns;
    values.source = legendSource;
    values.grouped = () => groups;
    return {
        metadata: { columns: metaColumns, objects: opts.globalObjects },
        categorical: {
            categories: [{ source: catSource, values: categories, identity: categories.map(() => ({}) as powerbi.DataViewScopeIdentity) }],
            values,
        },
    };
}

/** Synthetic per-indicator values with very different magnitudes (what one SWITCH measure would return). */
export const INDICATORS: Record<string, (number | null)[]> = {
    "Sales": [320e6, 410e6, 380e6, 450e6, 290e6, 500e6, 470e6, 330e6, 360e6, 420e6, 480e6, 495e6],
    "Quantity": [21000, 32000, 28000, 41000, 19000, 50000, 45000, 23000, 27000, 36000, 44000, 48000],
    "Profit": [40e6, 55e6, 48e6, 70e6, 22e6, 90e6, 81e6, 35e6, 44e6, 62e6, 85e6, 95e6],
    "Margin": [12.5, 18.1, 15.2, 22.4, 9.8, 25.0, 21.3, 11.4, 14.0, 19.7, 23.5, 24.1],
    "Average Basket": [1.2e6, 1.5e6, 1.4e6, 1.7e6, 1.1e6, 1.9e6, 1.8e6, 1.25e6, 1.35e6, 1.6e6, 1.75e6, 1.85e6],
};

export function pick(names: string[]): Record<string, (number | null)[]> {
    return Object.fromEntries(names.map(n => [n, INDICATORS[n]]));
}

/**
 * Builds a categorical data view with BOTH independent legends populated (Mapping 1 in capabilities.json):
 *  - `categories` contains `[category, columnLegend]` (Cartesian product of X categories × columnMembers)
 *  - `values.grouped()` groups by `lineLegend` (one group per lineMember)
 * Column measures depend only on `columnMembers`; Line measures depend only on `lineMembers`.
 */
export function buildDualLegendDataView(
    categories: powerbi.PrimitiveValue[],
    columnMembers: (string | null)[],
    lineMembers: (string | null)[],
    measures: GroupedMeasureSpec[],
    opts: {
        columnLegendName?: string;
        lineLegendName?: string;
        globalObjects?: powerbi.DataViewObjects;
        columnMemberObjects?: Record<string, powerbi.DataViewObjects>;
        lineMemberObjects?: Record<string, powerbi.DataViewObjects>;
    } = {},
): powerbi.DataView {
    const catSource: powerbi.DataViewMetadataColumn = { displayName: "Month", queryName: "Dates.Month", roles: { category: true }, index: 0 };
    const colLegendSource: powerbi.DataViewMetadataColumn = {
        displayName: opts.columnLegendName ?? "Column Indicator",
        queryName: "Column Metric Selector.Indicator",
        roles: { columnLegend: true },
        index: 1,
    };
    const lineLegendSource: powerbi.DataViewMetadataColumn = {
        displayName: opts.lineLegendName ?? "Line Indicator",
        queryName: "Line Metric Selector.Indicator",
        roles: { lineLegend: true },
        index: 2,
    };

    const flatCats: powerbi.PrimitiveValue[] = [];
    const flatColMembers: powerbi.PrimitiveValue[] = [];
    const catIdentities: powerbi.DataViewScopeIdentity[] = [];
    const colIdentities: powerbi.DataViewScopeIdentity[] = [];
    const colObjects: powerbi.DataViewObjects[] = [];
    const rowRef: { xi: number; cm: string | null }[] = [];

    categories.forEach((cat, xi) => {
        for (const cm of columnMembers) {
            flatCats.push(cat);
            flatColMembers.push(cm);
            catIdentities.push({ key: `cat:${String(cat)}` } as unknown as powerbi.DataViewScopeIdentity);
            colIdentities.push({ key: `col:${cm ?? "∅"}` } as unknown as powerbi.DataViewScopeIdentity);
            colObjects.push((cm !== null ? opts.columnMemberObjects?.[cm] : undefined) ?? {});
            rowRef.push({ xi, cm });
        }
    });

    const flatValues: powerbi.DataViewValueColumn[] = [];
    const groups: powerbi.DataViewValueColumnGroup[] = lineMembers.map(lm => {
        const lKey = lm === null ? "∅" : lm;
        const cols = measures.map((m, i) => {
            const roles: { [r: string]: boolean } = {};
            const roleList = Array.isArray(m.role) ? m.role : [m.role];
            for (const r of roleList) roles[r] = true;
            const source: powerbi.DataViewMetadataColumn = {
                displayName: m.name,
                queryName: m.queryName ?? `Measures.${m.name.replace(/\s/g, "")}`,
                roles, index: i + 3, isMeasure: true, format: m.format, groupName: lm ?? undefined,
            };
            const isCol = roleList.includes("columnValues");
            const values = rowRef.map(({ xi, cm }) => {
                const key = isCol ? (cm ?? "∅") : lKey;
                return m.byMember[key]?.[xi] ?? null;
            });
            const col: powerbi.DataViewValueColumn = { source, values };
            if (m.formatByMember) {
                col.objects = rowRef.map(({ cm }) => {
                    const key = isCol ? (cm ?? "∅") : lKey;
                    const fmt = m.formatByMember![key];
                    return fmt ? { general: { formatString: fmt } } : {};
                });
            }
            if (m.highlightsByMember) {
                col.highlights = rowRef.map(({ xi, cm }) => {
                    const key = isCol ? (cm ?? "∅") : lKey;
                    return m.highlightsByMember![key]?.[xi] ?? null;
                });
            }
            flatValues.push(col);
            return col;
        });
        return {
            name: lm as unknown as powerbi.PrimitiveValue,
            identity: { key: `line:${lKey}` } as unknown as powerbi.visuals.CustomVisualOpaqueIdentity,
            objects: lm !== null ? opts.lineMemberObjects?.[lm] : undefined,
            values: cols,
        } as powerbi.DataViewValueColumnGroup;
    });

    const metaColumns: powerbi.DataViewMetadataColumn[] = [catSource, colLegendSource, lineLegendSource];
    for (const m of measures) {
        metaColumns.push({ displayName: m.name, queryName: m.queryName ?? `Measures.${m.name.replace(/\s/g, "")}`, isMeasure: true, index: metaColumns.length });
    }
    const values = flatValues as unknown as powerbi.DataViewValueColumns;
    values.source = lineLegendSource;
    values.grouped = () => groups;

    return {
        metadata: { columns: metaColumns, objects: opts.globalObjects },
        categorical: {
            categories: [
                { source: catSource, values: flatCats, identity: catIdentities },
                { source: colLegendSource, values: flatColMembers, identity: colIdentities, objects: colObjects },
            ],
            values,
        },
    };
}

export interface HierarchyLevelSpec {
    name: string;
    values: powerbi.PrimitiveValue[];
}

/**
 * Builds a hierarchical categorical data view (supporting single active level or Expand All with multiple
 * category columns), optionally combined with independent Column Legend and Line Legend.
 */
export function buildHierarchyDataView(
    levels: HierarchyLevelSpec[],
    columnMembers: string[],
    lineMembers: string[],
    measures: GroupedMeasureSpec[],
    opts: {
        columnLegendName?: string;
        lineLegendName?: string;
        globalObjects?: powerbi.DataViewObjects;
        columnMemberObjects?: Record<string, powerbi.DataViewObjects>;
        lineMemberObjects?: Record<string, powerbi.DataViewObjects>;
    } = {},
): powerbi.DataView {
    const xCount = levels[0]?.values.length ?? 0;
    const catSources: powerbi.DataViewMetadataColumn[] = levels.map((lv, idx) => ({
        displayName: lv.name,
        queryName: `Hierarchy.${lv.name.replace(/\s/g, "")}`,
        roles: { category: true },
        index: idx,
    }));

    const colLegendSource: powerbi.DataViewMetadataColumn = {
        displayName: opts.columnLegendName ?? "Column Legend",
        queryName: "Column Metric Selector.Indicator",
        roles: { columnLegend: true },
        index: levels.length,
    };
    const lineLegendSource: powerbi.DataViewMetadataColumn = {
        displayName: opts.lineLegendName ?? "Line Legend",
        queryName: "Line Metric Selector.Indicator",
        roles: { lineLegend: true },
        index: levels.length + 1,
    };

    const flatLevels: powerbi.PrimitiveValue[][] = levels.map(() => []);
    const levelIdentities: powerbi.DataViewScopeIdentity[][] = levels.map(() => []);
    const flatColMembers: powerbi.PrimitiveValue[] = [];
    const colIdentities: powerbi.DataViewScopeIdentity[] = [];
    const colObjects: powerbi.DataViewObjects[] = [];
    const rowRef: { xi: number; cm: string }[] = [];

    for (let xi = 0; xi < xCount; xi++) {
        for (const cm of columnMembers) {
            levels.forEach((lv, li) => {
                flatLevels[li].push(lv.values[xi]);
                levelIdentities[li].push({ key: `${lv.name}:${String(lv.values[xi])}` } as unknown as powerbi.DataViewScopeIdentity);
            });
            flatColMembers.push(cm);
            colIdentities.push({ key: `col:${cm}` } as unknown as powerbi.DataViewScopeIdentity);
            colObjects.push(opts.columnMemberObjects?.[cm] ?? {});
            rowRef.push({ xi, cm });
        }
    }

    const flatValues: powerbi.DataViewValueColumn[] = [];
    const groups: powerbi.DataViewValueColumnGroup[] = lineMembers.map(lm => {
        const cols = measures.map((m, i) => {
            const roles: { [r: string]: boolean } = {};
            const roleList = Array.isArray(m.role) ? m.role : [m.role];
            for (const r of roleList) roles[r] = true;
            const source: powerbi.DataViewMetadataColumn = {
                displayName: m.name,
                queryName: m.queryName ?? `Measures.${m.name.replace(/\s/g, "")}`,
                roles, index: i + levels.length + 2, isMeasure: true, format: m.format, groupName: lm,
            };
            const isCol = roleList.includes("columnValues");
            const values = rowRef.map(({ xi, cm }) => m.byMember[isCol ? cm : lm]?.[xi] ?? null);
            const col: powerbi.DataViewValueColumn = { source, values };
            if (m.formatByMember) {
                col.objects = rowRef.map(({ cm }) => {
                    const fmt = m.formatByMember![isCol ? cm : lm];
                    return fmt ? { general: { formatString: fmt } } : {};
                });
            }
            flatValues.push(col);
            return col;
        });
        return {
            name: lm,
            identity: { key: `line:${lm}` } as unknown as powerbi.visuals.CustomVisualOpaqueIdentity,
            objects: opts.lineMemberObjects?.[lm],
            values: cols,
        } as powerbi.DataViewValueColumnGroup;
    });

    const metaColumns: powerbi.DataViewMetadataColumn[] = [...catSources, colLegendSource, lineLegendSource];
    const values = flatValues as unknown as powerbi.DataViewValueColumns;
    values.source = lineLegendSource;
    values.grouped = () => groups;

    return {
        metadata: { columns: metaColumns, objects: opts.globalObjects },
        categorical: {
            categories: [
                ...levels.map((_, li) => ({
                    source: catSources[li],
                    values: flatLevels[li],
                    identity: levelIdentities[li],
                })),
                { source: colLegendSource, values: flatColMembers, identity: colIdentities, objects: colObjects },
            ],
            values,
        },
    };
}
