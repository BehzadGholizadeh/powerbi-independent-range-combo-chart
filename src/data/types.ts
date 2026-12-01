import powerbi from "powerbi-visuals-api";

export type SeriesKind = "column" | "line";
export type RangeMode = "auto" | "manual" | "manualMin" | "manualMax";
export type OutOfRangeMode = "clip" | "hide";
export type LineStyle = "solid" | "dashed" | "dotted";
export type BlankMode = "gap" | "connect";
export type AxisSide = "left" | "right";
export type FormatMode = "inherit" | "auto" | "custom";
export type ColumnLabelPosition = "auto" | "outsideEnd" | "insideEnd" | "insideCenter" | "insideBase";
export type LineLabelPosition = "auto" | "above" | "below" | "center";
export type LabelPosition = ColumnLabelPosition | LineLabelPosition;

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
    showLabels: boolean | null;
    /** 0 = auto, 1 = none, -1 = custom, otherwise the unit (1e3, 1e6 …) */
    displayUnits: number;
    /** used when displayUnits === -1 */
    customDisplayUnit: number;
    /** null = auto */
    decimals: number | null;
    formatMode: FormatMode;
    customFormat: string;
    labelPosition: LabelPosition;
    labelColor: string;
    labelFontSize: number;
    range: RangeConfig;
    outOfRange: OutOfRangeMode;
    /** 0 = independent scale. Series with the same non-zero group share the union of their ranges. */
    scaleGroup: number;
    showAxis: boolean;
    axisPosition: AxisSide;
    /** "" = series name */
    axisTitle: string;
}

export type LabelRotation = "auto" | "0" | "45" | "90";
export type LabelDensity = "auto" | "low" | "medium" | "high";
export type GridStyle = "solid" | "dashed" | "dotted";
export type ScaleGroupingMode = "independent" | "sharedByType" | "unified";

export interface ScaleGroupingSettings {
    mode: ScaleGroupingMode;
    column: RangeConfig;
    line: RangeConfig;
    unified: RangeConfig;
}

/** X-axis. Visible-element settings only – categories are always laid out on the band scale. */
export interface CategoryAxisSettings {
    show: boolean;
    showLabels: boolean;
    fontSize: number;
    color: string;
    rotation: LabelRotation;
    /** 0 = automatic thinning, N = show every N-th label */
    labelInterval: number;
    showTitle: boolean;
    /** "" = name of the category field */
    titleText: string;
    titleFontSize: number;
    titleColor: string;
    showLine: boolean;
    lineColor: string;
    showTicks: boolean;
    innerPadding: number;
}

/**
 * Visible value axes of one series kind (Column axis ≈ Y-axis, Line axis ≈ secondary Y-axis).
 * These settings never influence the internal per-series scales.
 */
export interface ValueAxisSettings {
    show: boolean;
    showLabels: boolean;
    fontSize: number;
    /** true: labels, title and line use each series' colour; false: `color` / `lineColor` */
    useSeriesColor: boolean;
    color: string;
    showTitle: boolean;
    titleFontSize: number;
    showLine: boolean;
    lineColor: string;
    showTicks: boolean;
    density: LabelDensity;
    formatMode: FormatMode;
    customFormat: string;
    /** -2 = inherit series, 0 = auto, 1 = none, -1 = custom, else unit */
    displayUnits: number;
    customDisplayUnit: number;
    decimals: number | null;
}

export interface DataLabelSettings<P extends string = LabelPosition> {
    show: boolean;
    position: P;
    fontSize: number;
    color: string;
    bold: boolean;
    showBackground: boolean;
    backgroundColor: string;
    formatMode: FormatMode;
    customFormat: string;
    displayUnits: number;
    customDisplayUnit: number;
    decimals: number | null;
}

export interface TooltipSettings {
    show: boolean;
    formatMode: FormatMode;
    customFormat: string;
    displayUnits: number;
    customDisplayUnit: number;
    decimals: number | null;
}

export interface GridlineSettings {
    show: boolean;
    /** which kind's first visible series provides the gridline positions */
    reference: SeriesKind;
    color: string;
    thickness: number;
    style: GridStyle;
}

export interface GlobalSettings {
    legend: {
        show: boolean;
        showColumnLegend: boolean;
        showLineLegend: boolean;
        position: "top" | "bottom";
        fontSize: number;
        color: string;
        showControls: boolean;
    };
    categoryAxis: CategoryAxisSettings;
    columnAxis: ValueAxisSettings;
    lineAxis: ValueAxisSettings;
    gridlines: GridlineSettings;
    dataLabels: { fontSize: number; color: string };
    columnDataLabels: DataLabelSettings<ColumnLabelPosition>;
    lineDataLabels: DataLabelSettings<LineLabelPosition>;
    tooltips: TooltipSettings;
    axesVisibility: { showAllAxes: boolean };
    scaleGrouping: ScaleGroupingSettings;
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
    /** Per-point dynamic format strings from DataViewValueColumn.objects[i].general.formatString, if any vary. */
    pointFormatStrings?: (string | undefined)[] | null;
    settings: SeriesSettings;
    /**
     * Legend member this series was generated for (dynamic series), or null for a traditional measure series.
     * Dynamic series are keyed by member value, never by position, so re-ordering members keeps each one's state.
     */
    legendMember: string | null;
    /** Where the format pane persists this series' settings (measure metadata, or the legend member's identity). */
    selector: powerbi.data.Selector;
    /** Series with the same settingsKey share one set of format-pane settings. */
    settingsKey: string;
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
    /** Display name of the Column legend field, or null when not used. */
    columnLegendName: string | null;
    /** Display name of the Line legend field, or null when not used. */
    lineLegendName: string | null;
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
