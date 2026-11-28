/**
 * Defaults and parsing of persisted formatting objects. Pure (no host access).
 */
import powerbi from "powerbi-visuals-api";
import {
    AxisSide, BlankMode, GlobalSettings, GridStyle, LabelDensity, LabelRotation, LineStyle, OutOfRangeMode, RangeMode,
    SeriesKind, SeriesSettings, ValueAxisSettings,
} from "./data/types";

type Objects = powerbi.DataViewObjects | undefined;

export function readProp<T>(objects: Objects, objectName: string, prop: string, fallback: T): T {
    const obj = objects?.[objectName];
    if (!obj) return fallback;
    const v = obj[prop];
    return v === undefined || v === null ? fallback : (v as unknown as T);
}

export function readColor(objects: Objects, objectName: string, prop: string, fallback: string): string {
    const v = readProp<powerbi.Fill | undefined>(objects, objectName, prop, undefined);
    return v?.solid?.color ?? fallback;
}

export function readNumber(objects: Objects, objectName: string, prop: string, fallback: number | null): number | null {
    const v = readProp<unknown>(objects, objectName, prop, undefined);
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
    return fallback;
}

function readEnum<T extends string>(objects: Objects, objectName: string, prop: string, allowed: readonly T[], fallback: T): T {
    const v = readProp<unknown>(objects, objectName, prop, undefined);
    return typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
    return Math.min(hi, Math.max(lo, n));
}

export const RANGE_MODES: readonly RangeMode[] = ["auto", "manual", "manualMin", "manualMax"];
export const OUT_OF_RANGE_MODES: readonly OutOfRangeMode[] = ["clip", "hide"];
export const LINE_STYLES: readonly LineStyle[] = ["solid", "dashed", "dotted"];
export const BLANK_MODES: readonly BlankMode[] = ["gap", "connect"];
export const AXIS_SIDES: readonly AxisSide[] = ["left", "right"];

export function defaultSeriesSettings(kind: SeriesKind, color: string): SeriesSettings {
    return {
        show: true,
        color,
        transparency: 0,
        lineWidth: 2,
        lineStyle: "solid",
        showMarkers: true,
        markerSize: 6,
        blanks: "gap",
        showLabels: false,
        displayUnits: 0,
        decimals: null,
        range: {
            mode: "auto",
            manualMin: null,
            manualMax: null,
            includeZero: kind === "column",
            paddingPercent: kind === "column" ? 5 : 10,
            nice: true,
        },
        outOfRange: "clip",
        scaleGroup: 0,
        showAxis: true,
        axisPosition: kind === "column" ? "left" : "right",
        axisTitle: "",
    };
}

/** Parse the per-series object (stored on the measure's metadata column). */
export function parseSeriesSettings(objects: Objects, kind: SeriesKind, defaultColor: string): SeriesSettings {
    const d = defaultSeriesSettings(kind, defaultColor);
    const o = "series";
    const decimals = readNumber(objects, o, "decimals", null);
    return {
        show: readProp(objects, o, "show", d.show),
        color: readColor(objects, o, "color", d.color),
        transparency: clamp(readNumber(objects, o, "transparency", d.transparency) ?? 0, 0, 100),
        lineWidth: clamp(readNumber(objects, o, "lineWidth", d.lineWidth) ?? 2, 0.5, 20),
        lineStyle: readEnum(objects, o, "lineStyle", LINE_STYLES, d.lineStyle),
        showMarkers: readProp(objects, o, "showMarkers", d.showMarkers),
        markerSize: clamp(readNumber(objects, o, "markerSize", d.markerSize) ?? 6, 1, 30),
        blanks: readEnum(objects, o, "blanks", BLANK_MODES, d.blanks),
        showLabels: readProp(objects, o, "showLabels", d.showLabels),
        displayUnits: readNumber(objects, o, "displayUnits", d.displayUnits) ?? 0,
        decimals: decimals === null ? null : clamp(Math.round(decimals), 0, 9),
        range: {
            mode: readEnum(objects, o, "rangeMode", RANGE_MODES, d.range.mode),
            // Manual bounds are passed through untouched – validation happens in the range engine,
            // which reports problems instead of rewriting the values.
            manualMin: readNumber(objects, o, "rangeMin", null),
            manualMax: readNumber(objects, o, "rangeMax", null),
            includeZero: readProp(objects, o, "includeZero", d.range.includeZero),
            paddingPercent: clamp(readNumber(objects, o, "padding", d.range.paddingPercent) ?? 0, 0, 100),
            nice: readProp(objects, o, "niceBounds", d.range.nice),
        },
        outOfRange: readEnum(objects, o, "outOfRange", OUT_OF_RANGE_MODES, d.outOfRange),
        scaleGroup: Math.max(0, Math.round(readNumber(objects, o, "scaleGroup", 0) ?? 0)),
        showAxis: readProp(objects, o, "showAxis", d.showAxis),
        axisPosition: readEnum(objects, o, "axisPosition", AXIS_SIDES, d.axisPosition),
        axisTitle: readProp<string>(objects, o, "axisTitle", d.axisTitle),
    };
}

export const DEFAULT_TEXT_COLOR = "#605E5C";
export const DEFAULT_LINE_COLOR = "#C8C6C4";

export const LABEL_ROTATIONS: readonly LabelRotation[] = ["auto", "0", "45", "90"];
export const LABEL_DENSITIES: readonly LabelDensity[] = ["auto", "low", "medium", "high"];
export const GRID_STYLES: readonly GridStyle[] = ["solid", "dashed", "dotted"];
const SERIES_KINDS: readonly SeriesKind[] = ["column", "line"];

function defaultValueAxis(): ValueAxisSettings {
    return {
        show: true, showLabels: true, fontSize: 9, useSeriesColor: true, color: DEFAULT_TEXT_COLOR,
        showTitle: true, titleFontSize: 9, showLine: true, lineColor: DEFAULT_LINE_COLOR, showTicks: true, density: "auto",
    };
}

export function defaultGlobalSettings(): GlobalSettings {
    return {
        legend: { show: true, showColumnLegend: true, showLineLegend: true, position: "top", fontSize: 9, color: DEFAULT_TEXT_COLOR, showControls: true },
        categoryAxis: {
            show: true, showLabels: true, fontSize: 9, color: DEFAULT_TEXT_COLOR, rotation: "auto", labelInterval: 0,
            showTitle: false, titleText: "", titleFontSize: 9, titleColor: DEFAULT_TEXT_COLOR,
            showLine: true, lineColor: DEFAULT_LINE_COLOR, showTicks: false, innerPadding: 20,
        },
        columnAxis: defaultValueAxis(),
        lineAxis: defaultValueAxis(),
        gridlines: { show: true, reference: "column", color: "#E1DFDD", thickness: 1, style: "solid" },
        dataLabels: { fontSize: 8, color: DEFAULT_TEXT_COLOR },
        general: { showWarnings: true },
    };
}

const fontSize = (objects: Objects, o: string, p: string, fallback: number) =>
    clamp(readNumber(objects, o, p, fallback) ?? fallback, 6, 40);

function parseValueAxis(objects: Objects, o: string): ValueAxisSettings {
    const d = defaultValueAxis();
    return {
        show: readProp(objects, o, "show", d.show),
        showLabels: readProp(objects, o, "showLabels", d.showLabels),
        fontSize: fontSize(objects, o, "fontSize", d.fontSize),
        useSeriesColor: readProp(objects, o, "useSeriesColor", d.useSeriesColor),
        color: readColor(objects, o, "color", d.color),
        showTitle: readProp(objects, o, "showTitle", d.showTitle),
        titleFontSize: fontSize(objects, o, "titleFontSize", d.titleFontSize),
        showLine: readProp(objects, o, "showLine", d.showLine),
        lineColor: readColor(objects, o, "lineColor", d.lineColor),
        showTicks: readProp(objects, o, "showTicks", d.showTicks),
        density: readEnum(objects, o, "density", LABEL_DENSITIES, d.density),
    };
}

export function parseGlobalSettings(objects: Objects): GlobalSettings {
    const d = defaultGlobalSettings();
    const c = "categoryAxis";
    const dc = d.categoryAxis;
    return {
        legend: {
            show: readProp(objects, "legend", "show", d.legend.show),
            showColumnLegend: readProp(objects, "legend", "showColumnLegend", d.legend.showColumnLegend),
            showLineLegend: readProp(objects, "legend", "showLineLegend", d.legend.showLineLegend),
            position: readEnum(objects, "legend", "position", ["top", "bottom"] as const, d.legend.position),
            fontSize: fontSize(objects, "legend", "fontSize", d.legend.fontSize),
            color: readColor(objects, "legend", "color", d.legend.color),
            showControls: readProp(objects, "legend", "showControls", d.legend.showControls),
        },
        categoryAxis: {
            show: readProp(objects, c, "show", dc.show),
            showLabels: readProp(objects, c, "showLabels", dc.showLabels),
            fontSize: fontSize(objects, c, "fontSize", dc.fontSize),
            color: readColor(objects, c, "color", dc.color),
            rotation: readEnum(objects, c, "rotation", LABEL_ROTATIONS, dc.rotation),
            labelInterval: Math.max(0, Math.round(readNumber(objects, c, "labelInterval", 0) ?? 0)),
            showTitle: readProp(objects, c, "showTitle", dc.showTitle),
            titleText: readProp<string>(objects, c, "titleText", dc.titleText),
            titleFontSize: fontSize(objects, c, "titleFontSize", dc.titleFontSize),
            titleColor: readColor(objects, c, "titleColor", dc.titleColor),
            showLine: readProp(objects, c, "showLine", dc.showLine),
            lineColor: readColor(objects, c, "lineColor", dc.lineColor),
            showTicks: readProp(objects, c, "showTicks", dc.showTicks),
            innerPadding: clamp(readNumber(objects, c, "innerPadding", dc.innerPadding) ?? 20, 0, 90),
        },
        columnAxis: parseValueAxis(objects, "columnAxis"),
        lineAxis: parseValueAxis(objects, "lineAxis"),
        gridlines: {
            show: readProp(objects, "gridlines", "show", d.gridlines.show),
            reference: readEnum(objects, "gridlines", "reference", SERIES_KINDS, d.gridlines.reference),
            color: readColor(objects, "gridlines", "color", d.gridlines.color),
            thickness: clamp(readNumber(objects, "gridlines", "thickness", d.gridlines.thickness) ?? 1, 0.5, 10),
            style: readEnum(objects, "gridlines", "style", GRID_STYLES, d.gridlines.style),
        },
        dataLabels: {
            fontSize: fontSize(objects, "dataLabels", "fontSize", d.dataLabels.fontSize),
            color: readColor(objects, "dataLabels", "color", d.dataLabels.color),
        },
        general: {
            showWarnings: readProp(objects, "general", "showWarnings", d.general.showWarnings),
        },
    };
}
