/**
 * Geometry for the chart: legend rows, stacked value axes, category axis, plot rectangle. Pure.
 *
 * Space is reserved only for axis elements that are visible (labels, ticks, titles). Hiding axes changes the
 * plot rectangle, never the per-series scales (those come from each series' domain and the plot height).
 */
import { scaleLinear, scaleBand, ScaleBand } from "d3-scale";
import { CategoryAxisSettings, GlobalSettings, LabelDensity, SeriesModel, SeriesKind, ValueAxisSettings } from "../data/types";
import { AxisSpec } from "../scales/scaleResolver";
import { axisTickFormatter, NumberFormatter } from "../utils/format";
import { measureText, ptToPx, truncate } from "../utils/textMeasure";

export interface Rect { x: number; y: number; w: number; h: number }

/**
 * A legend entry. kind "control" is one of the All / None buttons (keys LEGEND_ALL / LEGEND_NONE).
 * hidden = the series is switched off locally (checkbox cleared); it is not a Power BI filter.
 */
export interface LegendItem { key: string; name: string; kind: SeriesKind | "control"; color: string; hidden: boolean }
export interface LegendItemLayout extends LegendItem { x: number; y: number; w: number; label: string }
export interface LegendLayout { items: LegendItemLayout[]; height: number; rowHeight: number }
export interface LegendPanelInput { kind: SeriesKind; title: string; items: LegendItem[] }
export interface LegendPanelLayout extends LegendLayout { kind: SeriesKind; title: string; y: number; titleWidth: number }

export const LEGEND_SWATCH = 14;
/** checkbox square drawn before each series swatch */
export const LEGEND_CHECK = 11;
export const LEGEND_COL_ALL = "__legend_col_all";
export const LEGEND_COL_NONE = "__legend_col_none";
export const LEGEND_LINE_ALL = "__legend_line_all";
export const LEGEND_LINE_NONE = "__legend_line_none";
/** x where a series item's text starts */
export const LEGEND_TEXT_X = LEGEND_CHECK + 4 + LEGEND_SWATCH + 5;
const LEGEND_GAP = 14;
const LEGEND_MAX_ROWS = 3;
const LEGEND_PANEL_GAP = 4;

export function layoutLegend(items: LegendItem[], width: number, fontPx: number, startX = 0): LegendLayout {
    const rowHeight = Math.ceil(fontPx + 8);
    const out: LegendItemLayout[] = [];
    let x = startX;
    let row = 0;
    const maxLabel = Math.max(40, width * 0.5);
    for (const it of items) {
        const label = truncate(it.name, maxLabel, fontPx);
        const w = it.kind === "control" ? measureText(label, fontPx) + 10 : LEGEND_TEXT_X + measureText(label, fontPx);
        if (x > 0 && x + w > width) {
            row++;
            x = 0;
        }
        if (row >= LEGEND_MAX_ROWS) break;
        out.push({ ...it, x, y: row * rowHeight, w, label });
        x += w + LEGEND_GAP;
    }
    return { items: out, height: out.length ? (row + 1) * rowHeight + 4 : 0, rowHeight };
}

export function layoutLegendPanels(
    panels: LegendPanelInput[],
    width: number,
    fontPx: number,
): { panels: LegendPanelLayout[]; height: number; rowHeight: number; items: LegendItemLayout[] } {
    const out: LegendPanelLayout[] = [];
    let y = 0;
    let rowHeight = Math.ceil(fontPx + 8);
    for (const p of panels) {
        if (!p.items.length) continue;
        const titleWidth = p.title ? measureText(p.title, fontPx) + 10 : 0;
        const l = layoutLegend(p.items, width, fontPx, titleWidth);
        if (!l.items.length) continue;
        if (out.length > 0) y += LEGEND_PANEL_GAP;
        out.push({ ...l, kind: p.kind, title: p.title, y, titleWidth });
        y += l.height;
        rowHeight = l.rowHeight;
    }
    return {
        panels: out,
        height: y,
        rowHeight,
        items: out.flatMap(p => p.items),
    };
}

export interface AxisLayout {
    spec: AxisSpec;
    /** x of the axis line in svg coordinates */
    x: number;
    width: number;
    ticks: number[];
    format: NumberFormatter;
    /** horizontal offset of tick labels from the axis line */
    labelOffset: number;
}

export interface XAxisLayout {
    show: boolean;
    showLabels: boolean;
    /** label rotation in degrees (0, 45 or 90) */
    angle: number;
    step: number;
    height: number;
    maxLabelWidth: number;
    fontPx: number;
    /** y of the title baseline relative to the plot bottom, or null when no title is drawn */
    titleY: number | null;
    titleText: string;
    titleFontPx: number;
}

export interface GridLayout {
    seriesKey: string;
    domain: [number, number];
    ticks: number[];
}

export interface ChartLayout {
    width: number;
    height: number;
    legend: { panels: LegendPanelLayout[]; items: LegendItemLayout[]; height: number; rowHeight: number; y: number };
    plot: Rect;
    axes: AxisLayout[];
    droppedAxes: number;
    xAxis: XAxisLayout;
    xBand: ScaleBand<number>;
    grid: GridLayout | null;
    warningsY: number;
}

export interface LayoutInput {
    width: number;
    height: number;
    settings: GlobalSettings;
    legendItems?: LegendItem[];
    legendPanels?: LegendPanelInput[];
    categoryLabels: string[];
    /** shown as X-axis title when no title text is set */
    categoryName?: string;
    axes: AxisSpec[];
    seriesByKey: Map<string, SeriesModel>;
    /** internal scale used for gridlines (see scaleResolver.gridReference) */
    gridReference?: { seriesKey: string; kind: SeriesKind; domain: [number, number] } | null;
    hasWarnings: boolean;
    locale?: string;
}

const TICK = 4;
const AXIS_GAP = 6;
const MIN_PLOT_FRACTION = 0.4;

const DENSITY_SPACING: Record<LabelDensity, number> = { auto: 45, low: 70, medium: 45, high: 28 };

export function tickCountFor(plotHeight: number, density: LabelDensity = "auto"): number {
    return Math.max(2, Math.min(15, Math.floor(plotHeight / DENSITY_SPACING[density])));
}

export function axisSettingsFor(settings: GlobalSettings, kind: SeriesKind): ValueAxisSettings {
    return kind === "column" ? settings.columnAxis : settings.lineAxis;
}

function measureAxis(spec: AxisSpec, s: SeriesModel, plotHeight: number, a: ValueAxisSettings, locale?: string) {
    const ticks = scaleLinear().domain(spec.domain).ticks(tickCountFor(plotHeight, a.density));
    const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : Math.abs(spec.domain[1] - spec.domain[0]);
    const format = axisTickFormatter(s, spec.domain, step, locale, a);
    const fontPx = ptToPx(a.fontSize);
    let maxW = 0;
    if (a.showLabels) for (const t of ticks) maxW = Math.max(maxW, measureText(format(t), fontPx));
    const tick = a.showTicks ? TICK : 0;
    const labelOffset = tick + 3;
    const labelW = a.showLabels ? 3 + maxW : 0;
    const titleW = a.showTitle ? ptToPx(a.titleFontSize) + 6 : 0;
    const width = Math.ceil(tick + labelW + titleW + AXIS_GAP);
    return { ticks, format, width, labelOffset };
}

interface XMeasure { xAxis: XAxisLayout; height: number }

function measureXAxis(c: CategoryAxisSettings, labels: string[], plotW: number, viewportH: number, categoryName: string): XMeasure {
    const n = labels.length;
    const fontPx = ptToPx(c.fontSize);
    const titleFontPx = ptToPx(c.titleFontSize);
    const titleText = c.titleText.trim() || categoryName;
    const empty: XAxisLayout = {
        show: false, showLabels: false, angle: 0, step: 1, height: 0, maxLabelWidth: 0, fontPx,
        titleY: null, titleText, titleFontPx,
    };
    if (!c.show || n === 0) return { xAxis: empty, height: 0 };

    const tick = c.showTicks ? TICK : 0;
    const band = plotW / n;
    let angle = 0;
    let step = 1;
    let labelsH = 0;
    let maxLabelWidth = 0;
    if (c.showLabels) {
        for (const l of labels) maxLabelWidth = Math.max(maxLabelWidth, measureText(l, fontPx));
        const maxRotatedH = Math.max(fontPx + 6, viewportH * 0.28);
        const fitsFlat = maxLabelWidth + 6 <= band;
        const mode = c.rotation === "auto" ? (fitsFlat ? "0" : "45") : c.rotation;
        if (mode === "0") {
            angle = 0;
            step = Math.max(1, Math.ceil((maxLabelWidth + 6) / Math.max(band, 0.0001)));
            maxLabelWidth = Math.min(maxLabelWidth, band * step - 4);
            labelsH = fontPx + 6;
        } else if (mode === "45") {
            angle = 45;
            step = Math.max(1, Math.ceil((fontPx * 1.3) / Math.max(band, 0.0001)));
            maxLabelWidth = Math.min(maxLabelWidth, (maxRotatedH - fontPx) / 0.7071);
            labelsH = Math.ceil(maxLabelWidth * 0.7071 + fontPx + 6);
        } else {
            angle = 90;
            step = Math.max(1, Math.ceil((fontPx * 1.2) / Math.max(band, 0.0001)));
            maxLabelWidth = Math.min(maxLabelWidth, maxRotatedH - 6);
            labelsH = Math.ceil(maxLabelWidth + 8);
        }
        if (c.labelInterval > 0) step = c.labelInterval;
    }
    const titleH = c.showTitle && titleText ? titleFontPx + 6 : 0;
    const height = Math.ceil(tick + labelsH + titleH + (labelsH || titleH ? 0 : 2));
    return {
        xAxis: {
            show: true, showLabels: c.showLabels, angle, step, height, maxLabelWidth, fontPx,
            titleY: titleH ? tick + labelsH + titleFontPx : null, titleText, titleFontPx,
        },
        height,
    };
}

export function computeLayout(input: LayoutInput): ChartLayout {
    const { width, height, settings } = input;
    const legendFont = ptToPx(settings.legend.fontSize);
    const pad = 4;

    const legendWidth = Math.max(0, width - 2 * pad);
    const panelInputs: LegendPanelInput[] = input.legendPanels
        ? input.legendPanels
        : (input.legendItems?.length ? [{ kind: "column", title: "", items: input.legendItems }] : []);
    const legend = settings.legend.show && panelInputs.some(p => p.items.length > 0)
        ? layoutLegendPanels(panelInputs, legendWidth, legendFont)
        : { panels: [], items: [], height: 0, rowHeight: 0 };

    const warnFont = ptToPx(9);
    const warnH = input.hasWarnings ? Math.ceil(warnFont + 6) : 0;

    const topY = pad + (settings.legend.position === "top" ? legend.height : 0);
    const bottomReserved = pad + (settings.legend.position === "bottom" ? legend.height : 0) + warnH;

    const showAllAxes = settings.axesVisibility.showAllAxes;
    const effectiveCategoryAxis = showAllAxes ? settings.categoryAxis : { ...settings.categoryAxis, show: false };

    // Visible value axes: global Show All Axes AND kind's bulk axis switch AND per-series "Show value axis".
    const visibleSpecs = showAllAxes
        ? input.axes.filter(a => axisSettingsFor(settings, a.kind).show)
        : [];
    let axisSpecs = visibleSpecs.slice();
    let droppedAxes = 0;
    let axes: AxisLayout[] = [];
    let plotX = pad;
    let plotW = width - 2 * pad;
    let x = measureXAxis(effectiveCategoryAxis, input.categoryLabels, plotW, height, input.categoryName ?? "");
    let plotH = Math.max(10, height - topY - bottomReserved - x.height);

    // Two passes: axis widths depend on plot height (tick count); plot height depends on the x-axis, whose
    // label rotation depends on plot width.
    for (let pass = 0; pass < 2; pass++) {
        let measured = axisSpecs.map(spec => ({
            spec,
            ...measureAxis(spec, input.seriesByKey.get(spec.seriesKey)!, plotH, axisSettingsFor(settings, spec.kind), input.locale),
        }));
        droppedAxes = visibleSpecs.length - axisSpecs.length;
        while (measured.length && measured.reduce((a, m) => a + m.width, 0) > width * (1 - MIN_PLOT_FRACTION)) {
            measured = measured.slice(0, -1);
            droppedAxes++;
        }
        axisSpecs = measured.map(m => m.spec);

        const leftW = measured.filter(m => m.spec.side === "left").reduce((a, m) => a + m.width, 0);
        const rightW = measured.filter(m => m.spec.side === "right").reduce((a, m) => a + m.width, 0);
        plotX = pad + leftW;
        plotW = Math.max(10, width - 2 * pad - leftW - rightW);

        axes = [];
        let lx = plotX;
        let rx = plotX + plotW;
        for (const m of measured) {
            const a = { spec: m.spec, width: m.width, ticks: m.ticks, format: m.format, labelOffset: m.labelOffset };
            if (m.spec.side === "left") {
                axes.push({ ...a, x: lx });
                lx -= m.width;
            } else {
                axes.push({ ...a, x: rx });
                rx += m.width;
            }
        }
        x = measureXAxis(effectiveCategoryAxis, input.categoryLabels, plotW, height, input.categoryName ?? "");
        plotH = Math.max(10, height - topY - bottomReserved - x.height);
    }

    // Final ticks for the real plot height
    axes = axes.map(a => {
        const m = measureAxis(a.spec, input.seriesByKey.get(a.spec.seriesKey)!, plotH, axisSettingsFor(settings, a.spec.kind), input.locale);
        return { ...a, ticks: m.ticks, format: m.format };
    });

    // Gridlines follow an INTERNAL scale, so they still work when every axis is hidden.
    let grid: GridLayout | null = null;
    const ref = input.gridReference;
    if (settings.gridlines.show && ref) {
        const density = axisSettingsFor(settings, ref.kind).density;
        grid = { seriesKey: ref.seriesKey, domain: ref.domain, ticks: scaleLinear().domain(ref.domain).ticks(tickCountFor(plotH, density)) };
    }

    const n = input.categoryLabels.length;
    const inner = settings.categoryAxis.innerPadding / 100;
    const xBand = scaleBand<number>()
        .domain(Array.from({ length: n }, (_, i) => i))
        .range([0, plotW])
        .paddingInner(inner)
        .paddingOuter(inner / 2);

    const legendY = settings.legend.position === "top" ? pad : height - pad - legend.height;
    return {
        width,
        height,
        legend: { ...legend, y: legendY },
        plot: { x: plotX, y: topY, w: plotW, h: plotH },
        axes,
        droppedAxes,
        xAxis: x.xAxis,
        xBand,
        grid,
        warningsY: topY + plotH + x.height + warnFont + 2,
    };
}

/** Category index under plot-relative x, or -1. Uses the full step so gaps between bands still hit. */
export function categoryIndexAt(xBand: ScaleBand<number>, x: number): number {
    const n = xBand.domain().length;
    if (n === 0) return -1;
    const step = xBand.step();
    const start = xBand(0)! - (step - xBand.bandwidth()) / 2;
    const i = Math.floor((x - start) / step);
    return i >= 0 && i < n ? i : -1;
}
