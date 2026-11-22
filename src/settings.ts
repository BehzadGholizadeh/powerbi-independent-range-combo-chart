/**
 * Defaults and parsing of persisted formatting objects. Pure (no host access).
 */
import powerbi from "powerbi-visuals-api";
import {
    AxisSide, BlankMode, GlobalSettings, LineStyle, OutOfRangeMode, RangeMode, SeriesKind, SeriesSettings,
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
    };
}

export const DEFAULT_TEXT_COLOR = "#605E5C";

export function defaultGlobalSettings(): GlobalSettings {
    return {
        legend: { show: true, position: "top", fontSize: 9, color: DEFAULT_TEXT_COLOR },
        categoryAxis: { show: true, fontSize: 9, color: DEFAULT_TEXT_COLOR, innerPadding: 20 },
        valueAxes: { show: true, fontSize: 9, showTitles: true, gridlines: true, gridlineColor: "#E1DFDD" },
        dataLabels: { fontSize: 8, color: DEFAULT_TEXT_COLOR },
        general: { showWarnings: true },
    };
}

export function parseGlobalSettings(objects: Objects): GlobalSettings {
    const d = defaultGlobalSettings();
    return {
        legend: {
            show: readProp(objects, "legend", "show", d.legend.show),
            position: readEnum(objects, "legend", "position", ["top", "bottom"] as const, d.legend.position),
            fontSize: clamp(readNumber(objects, "legend", "fontSize", d.legend.fontSize) ?? 9, 6, 40),
            color: readColor(objects, "legend", "color", d.legend.color),
        },
        categoryAxis: {
            show: readProp(objects, "categoryAxis", "show", d.categoryAxis.show),
            fontSize: clamp(readNumber(objects, "categoryAxis", "fontSize", d.categoryAxis.fontSize) ?? 9, 6, 40),
            color: readColor(objects, "categoryAxis", "color", d.categoryAxis.color),
            innerPadding: clamp(readNumber(objects, "categoryAxis", "innerPadding", d.categoryAxis.innerPadding) ?? 20, 0, 90),
        },
        valueAxes: {
            show: readProp(objects, "valueAxes", "show", d.valueAxes.show),
            fontSize: clamp(readNumber(objects, "valueAxes", "fontSize", d.valueAxes.fontSize) ?? 9, 6, 40),
            showTitles: readProp(objects, "valueAxes", "showTitles", d.valueAxes.showTitles),
            gridlines: readProp(objects, "valueAxes", "gridlines", d.valueAxes.gridlines),
            gridlineColor: readColor(objects, "valueAxes", "gridlineColor", d.valueAxes.gridlineColor),
        },
        dataLabels: {
            fontSize: clamp(readNumber(objects, "dataLabels", "fontSize", d.dataLabels.fontSize) ?? 8, 6, 40),
            color: readColor(objects, "dataLabels", "color", d.dataLabels.color),
        },
        general: {
            showWarnings: readProp(objects, "general", "showWarnings", d.general.showWarnings),
        },
    };
}
