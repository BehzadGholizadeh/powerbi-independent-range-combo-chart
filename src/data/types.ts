import powerbi from "powerbi-visuals-api";

export type SeriesKind = "column" | "line";
export type RangeMode = "auto" | "manual" | "manualMin" | "manualMax";
export type OutOfRangeMode = "clip" | "hide";
export type LineStyle = "solid" | "dashed" | "dotted";
export type BlankMode = "gap" | "connect";
export type AxisSide = "left" | "right";

/** Range configuration for ONE series (pure data, no Power BI types). */
export interface RangeConfig {
    mode: RangeMode;
    /** Only read when mode is manual / manualMin. `null` = not provided by the user. */
    manualMin: number | null;
    manualMax: number | null;
    includeZero: boolean;
    /** Padding as a percentage of the data span, applied to auto-computed bounds only. */
    paddingPercent: number;
    /** Round auto-computed bounds outward to "nice" tick values. Never applied to manual bounds. */
    nice: boolean;
}

export interface SeriesSettings {
    show: boolean;
    color: string;
    /** 0 (opaque) – 100 (invisible) */
    transparency: number;
    lineWidth: number;
    lineStyle: LineStyle;
    showMarkers: boolean;
    markerSize: number;
    blanks: BlankMode;
    showLabels: boolean;
    /** 0 = auto, 1 = none, otherwise the unit (1e3, 1e6 …) */
    displayUnits: number;
    /** null = auto */
    decimals: number | null;
    range: RangeConfig;
    outOfRange: OutOfRangeMode;
    /** 0 = independent scale. Series with the same non-zero group share the union of their ranges. */
    scaleGroup: number;
    showAxis: boolean;
    axisPosition: AxisSide;
}

export interface GlobalSettings {
    legend: { show: boolean; position: "top" | "bottom"; fontSize: number; color: string };
    categoryAxis: { show: boolean; fontSize: number; color: string; innerPadding: number };
    valueAxes: { show: boolean; fontSize: number; showTitles: boolean; gridlines: boolean; gridlineColor: string };
    dataLabels: { fontSize: number; color: string };
    general: { showWarnings: boolean };
}

export interface SeriesModel {
    /** Stable key: role + queryName (a measure may legitimately be in both wells). */
    key: string;
    queryName: string;
    name: string;
    kind: SeriesKind;
    /** index of this series inside its kind (0-based) – used for default colours/axes */
    kindIndex: number;
    values: (number | null)[];
    /** null when the data view has no highlights */
    highlights: (number | null)[] | null;
    formatString: string | undefined;
    settings: SeriesSettings;
}

export interface TooltipExtra {
    name: string;
    values: (number | null)[];
    formatString: string | undefined;
}

export interface CategoryModel {
    labels: string[];
    rawValues: powerbi.PrimitiveValue[];
    identities: powerbi.visuals.ISelectionId[];
    displayName: string;
}

export interface ChartModel {
    category: CategoryModel;
    series: SeriesModel[];
    tooltipExtras: TooltipExtra[];
    settings: GlobalSettings;
    hasHighlights: boolean;
}

export interface RangeResult {
    min: number;
    max: number;
    dataMin: number | null;
    dataMax: number | null;
    /** true when user-supplied bounds were used as-is */
    manualMinApplied: boolean;
    manualMaxApplied: boolean;
    /** number of finite values below/above the final range */
    belowCount: number;
    aboveCount: number;
    warnings: string[];
}
