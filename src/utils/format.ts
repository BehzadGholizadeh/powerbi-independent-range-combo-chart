import { valueFormatter } from "powerbi-visuals-utils-formattingutils";
import { DataLabelSettings, FormatMode, SeriesModel, TooltipSettings, ValueAxisSettings } from "../data/types";

export type NumberFormatter = (v: number | null, pointIndex?: number) => string;

export function maxAbs(values: ReadonlyArray<number | null>): number {
    let m = 0;
    for (const v of values) if (v !== null && Number.isFinite(v)) m = Math.max(m, Math.abs(v));
    return m;
}

/** True for format strings that multiply by 100 (an unescaped, unquoted %). */
export function isPercentFormat(format: string | undefined): boolean {
    if (!format) return false;
    const stripped = format.replace(/"[^"]*"|'[^']*'|\\./g, "");
    return stripped.includes("%");
}

/** True if the format string already embeds Power BI / Excel comma scaling (e.g. `#,##0,"K"`). */
export function hasEmbeddedScale(format: string | undefined): boolean {
    if (!format) return false;
    const stripped = format.replace(/"[^"]*"|'[^']*'|\\./g, "");
    return /,[.,]*(?:$|;|[^0#?])/.test(stripped) || /,\s*$/.test(stripped);
}

const STANDARD_UNITS = new Set([0, 1, 1e3, 1e6, 1e9, 1e12]);

export function resolveDisplayUnit(displayUnits: number, customDisplayUnit: number, magnitude: number): number {
    if (displayUnits === 0) return autoUnit(magnitude);
    if (displayUnits === 1) return 1;
    if (displayUnits === -1) return customDisplayUnit > 0 ? customDisplayUnit : 1;
    return displayUnits > 0 ? displayUnits : 1;
}

/**
 * Deterministic formatting precedence:
 *  1. Element-level custom format (Data Label / Axis / Tooltip)
 *  2. Series-level custom format
 *  3. Dynamic format string (per-point or series-level from Power BI)
 *  4. Original measure/model format string (or undefined when formatMode === "auto")
 */
export function resolveFormatString(
    seriesFormat: string | undefined,
    seriesMode: FormatMode,
    seriesCustom: string,
    elementMode?: FormatMode,
    elementCustom?: string,
    pointFormat?: string,
): string | undefined {
    if (elementMode === "custom" && elementCustom && elementCustom.trim() !== "") return elementCustom;
    if (elementMode === "auto") return undefined;
    if (seriesMode === "custom" && seriesCustom.trim() !== "") return seriesCustom;
    if (seriesMode === "auto") return undefined;
    return pointFormat ?? seriesFormat;
}

/**
 * Formatter honouring the measure's format string, locale, display units, and decimal precision.
 * displayUnits: 0 = auto, 1 = none, -1 = custom (uses customDisplayUnit), else explicit unit.
 * Never mutates underlying numeric data.
 */
export function createFormatter(
    formatString: string | undefined,
    displayUnits: number,
    decimals: number | null,
    magnitude: number,
    locale?: string,
    customDisplayUnit = 1000,
): NumberFormatter {
    const resolvedUnit = resolveDisplayUnit(displayUnits, customDisplayUnit, magnitude);
    // Avoid double-scaling percentages or format strings that already embed comma scaling.
    const effectiveUnit = isPercentFormat(formatString) || hasEmbeddedScale(formatString) ? 1 : resolvedUnit;

    if (!STANDARD_UNITS.has(effectiveUnit) && effectiveUnit > 1) {
        const f = valueFormatter.create({
            format: formatString,
            value: 0,
            precision: decimals ?? undefined,
            cultureSelector: locale,
        });
        return (v: number | null) => (v === null || !Number.isFinite(v) ? "(Blank)" : f.format(v / effectiveUnit));
    }

    const unitValue = effectiveUnit <= 1 ? 0 : effectiveUnit;
    const f = valueFormatter.create({
        format: formatString,
        value: unitValue,
        precision: decimals ?? undefined,
        cultureSelector: locale,
    });
    return (v: number | null) => (v === null || !Number.isFinite(v) ? "(Blank)" : f.format(v));
}

function withPointFormats(
    s: SeriesModel,
    build: (fmt: string | undefined) => NumberFormatter,
    elementMode?: FormatMode,
    elementCustom?: string,
): NumberFormatter {
    const baseFmt = resolveFormatString(s.formatString, s.settings.formatMode, s.settings.customFormat, elementMode, elementCustom);
    const base = build(baseFmt);
    if (!s.pointFormatStrings || elementMode === "custom" || elementMode === "auto" || s.settings.formatMode !== "inherit") {
        return base;
    }
    const cache = new Map<string, NumberFormatter>();
    return (v: number | null, pointIndex?: number) => {
        if (pointIndex === undefined) return base(v);
        const pf = s.pointFormatStrings?.[pointIndex];
        if (!pf || pf === baseFmt) return base(v);
        let f = cache.get(pf);
        if (!f) {
            f = build(pf);
            cache.set(pf, f);
        }
        return f(v);
    };
}

/** Formatter for data labels of a series, combining element-level Data Label settings with series overrides. */
export function seriesLabelFormatter(
    s: SeriesModel,
    labelSettings?: Pick<DataLabelSettings, "formatMode" | "customFormat" | "displayUnits" | "customDisplayUnit" | "decimals">,
    locale?: string,
): NumberFormatter {
    const mag = maxAbs(s.values);
    const units = labelSettings && s.settings.displayUnits === 0 ? labelSettings.displayUnits : s.settings.displayUnits;
    const customUnit = labelSettings && s.settings.displayUnits === 0 ? labelSettings.customDisplayUnit : s.settings.customDisplayUnit;
    const decimals = s.settings.decimals ?? labelSettings?.decimals ?? null;
    return withPointFormats(
        s,
        fmt => createFormatter(fmt, units, decimals, mag, locale, customUnit),
        labelSettings?.formatMode,
        labelSettings?.customFormat,
    );
}

/** Formatter for data labels of a series (honours the series' display units). */
export function seriesValueFormatter(s: SeriesModel, locale?: string): NumberFormatter {
    return seriesLabelFormatter(s, undefined, locale);
}

/** Formatter for tooltips: full value by default, or honours Tooltip card / series overrides. */
export function seriesTooltipFormatter(
    s: SeriesModel,
    tooltipSettings?: TooltipSettings,
    locale?: string,
): NumberFormatter {
    const units = tooltipSettings ? tooltipSettings.displayUnits : 1;
    const customUnit = tooltipSettings ? tooltipSettings.customDisplayUnit : 1000;
    const decimals = tooltipSettings?.decimals ?? s.settings.decimals ?? null;
    const mag = maxAbs(s.values);
    return withPointFormats(
        s,
        fmt => createFormatter(fmt, units, decimals, mag, locale, customUnit),
        tooltipSettings?.formatMode,
        tooltipSettings?.customFormat,
    );
}

/** Formatter for axis ticks: honours ValueAxis number settings when set, otherwise series units + step precision. */
export function axisTickFormatter(
    s: SeriesModel,
    domain: [number, number],
    tickStep: number,
    locale?: string,
    axisSettings?: Pick<ValueAxisSettings, "formatMode" | "customFormat" | "displayUnits" | "customDisplayUnit" | "decimals">,
): NumberFormatter {
    const magnitude = Math.max(Math.abs(domain[0]), Math.abs(domain[1]));
    const useAxisUnits = axisSettings && axisSettings.displayUnits !== -2;
    const rawUnits = useAxisUnits ? axisSettings.displayUnits : s.settings.displayUnits;
    const customUnit = useAxisUnits ? axisSettings.customDisplayUnit : s.settings.customDisplayUnit;
    const unit = resolveDisplayUnit(rawUnits, customUnit, magnitude);
    const fmt = resolveFormatString(
        s.formatString,
        s.settings.formatMode,
        s.settings.customFormat,
        axisSettings?.formatMode,
        axisSettings?.customFormat,
    );
    let scaled = unit > 1 ? tickStep / unit : tickStep;
    if (isPercentFormat(fmt)) scaled *= 100;
    const decimals = axisSettings?.decimals ?? s.settings.decimals ?? decimalsForStep(scaled);
    return createFormatter(fmt, unit, decimals, magnitude, locale, customUnit);
}

export function autoUnit(magnitude: number): number {
    if (magnitude >= 1e12) return 1e12;
    if (magnitude >= 1e9) return 1e9;
    if (magnitude >= 1e6) return 1e6;
    if (magnitude >= 1e4) return 1e3;
    return 1;
}

export function decimalsForStep(step: number): number {
    if (!Number.isFinite(step) || step <= 0) return 0;
    if (step >= 1) return 0;
    return Math.min(6, Math.ceil(-Math.log10(step) - 1e-9));
}
