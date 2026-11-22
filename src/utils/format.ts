import { valueFormatter } from "powerbi-visuals-utils-formattingutils";
import { SeriesModel } from "../data/types";

export type NumberFormatter = (v: number | null) => string;

export function maxAbs(values: ReadonlyArray<number | null>): number {
    let m = 0;
    for (const v of values) if (v !== null && Number.isFinite(v)) m = Math.max(m, Math.abs(v));
    return m;
}

/**
 * Formatter honouring the measure's format string, locale, and the series' display-unit/decimal settings.
 * displayUnits: 0 = auto (unit chosen from the magnitude), 1 = none, else the explicit unit.
 */
export function createFormatter(
    formatString: string | undefined,
    displayUnits: number,
    decimals: number | null,
    magnitude: number,
    locale?: string,
): NumberFormatter {
    let unit = displayUnits === 0 ? autoUnit(magnitude) : displayUnits;
    if (unit === 1) unit = 0; // 0 tells valueFormatter "no display units"
    const unitValue = unit;

    const f = valueFormatter.create({
        format: formatString,
        value: unitValue,
        precision: decimals ?? undefined,
        cultureSelector: locale,
    });
    return (v: number | null) => (v === null || !Number.isFinite(v) ? "(Blank)" : f.format(v));
}

/** Formatter for data labels of a series (honours the series' display units). */
export function seriesValueFormatter(s: SeriesModel, locale?: string): NumberFormatter {
    return createFormatter(s.formatString, s.settings.displayUnits, s.settings.decimals, maxAbs(s.values), locale);
}

/** Formatter for tooltips: full value with the measure's format string (as native Power BI tooltips). */
export function seriesTooltipFormatter(s: SeriesModel, locale?: string): NumberFormatter {
    return createFormatter(s.formatString, 1, s.settings.decimals, 0, locale);
}

/** Formatter for axis ticks: same units as the series, precision derived from the tick step. */
export function axisTickFormatter(s: SeriesModel, domain: [number, number], tickStep: number, locale?: string): NumberFormatter {
    const magnitude = Math.max(Math.abs(domain[0]), Math.abs(domain[1]));
    let unit = s.settings.displayUnits;
    if (unit === 0) unit = autoUnit(magnitude);
    let scaled = unit > 1 ? tickStep / unit : tickStep;
    if (isPercentFormat(s.formatString)) scaled *= 100;
    const decimals = s.settings.decimals ?? decimalsForStep(scaled);
    return createFormatter(s.formatString, unit, decimals, magnitude, locale);
}

/** True for format strings that multiply by 100 (an unescaped, unquoted %). */
export function isPercentFormat(format: string | undefined): boolean {
    if (!format) return false;
    const stripped = format.replace(/"[^"]*"|'[^']*'|\\./g, "");
    return stripped.includes("%");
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
    return Math.min(9, Math.ceil(-Math.log10(step) - 1e-9));
}
