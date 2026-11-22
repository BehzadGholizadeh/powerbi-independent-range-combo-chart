/**
 * Geometry for the chart: legend rows, stacked value axes, category axis, plot rectangle. Pure.
 */
import { scaleLinear, scaleBand, ScaleBand } from "d3-scale";
import { GlobalSettings, SeriesModel, SeriesKind } from "../data/types";
import { AxisSpec } from "../scales/scaleResolver";
import { axisTickFormatter, NumberFormatter } from "../utils/format";
import { measureText, ptToPx, truncate } from "../utils/textMeasure";

export interface Rect { x: number; y: number; w: number; h: number }

export interface LegendItem { key: string; name: string; kind: SeriesKind; color: string; hidden: boolean }
export interface LegendItemLayout extends LegendItem { x: number; y: number; w: number; label: string }
export interface LegendLayout { items: LegendItemLayout[]; height: number; rowHeight: number }

export const LEGEND_SWATCH = 14;
const LEGEND_GAP = 14;
const LEGEND_MAX_ROWS = 3;

export function layoutLegend(items: LegendItem[], width: number, fontPx: number): LegendLayout {
    const rowHeight = Math.ceil(fontPx + 8);
    const out: LegendItemLayout[] = [];
    let x = 0;
    let row = 0;
    const maxLabel = Math.max(40, width * 0.5);
    for (const it of items) {
        const label = truncate(it.name, maxLabel, fontPx);
        const w = LEGEND_SWATCH + 5 + measureText(label, fontPx);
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

export interface AxisLayout {
    spec: AxisSpec;
    /** x of the axis line in svg coordinates */
    x: number;
    width: number;
    ticks: number[];
    format: NumberFormatter;
}

export interface XAxisLayout {
    show: boolean;
    rotated: boolean;
    step: number;
    height: number;
    maxLabelWidth: number;
    fontPx: number;
}

export interface ChartLayout {
    width: number;
    height: number;
    legend: LegendLayout & { y: number };
    plot: Rect;
    axes: AxisLayout[];
    droppedAxes: number;
    xAxis: XAxisLayout;
    xBand: ScaleBand<number>;
    warningsY: number;
}

export interface LayoutInput {
    width: number;
    height: number;
    settings: GlobalSettings;
    legendItems: LegendItem[];
    categoryLabels: string[];
    axes: AxisSpec[];
    seriesByKey: Map<string, SeriesModel>;
    hasWarnings: boolean;
    locale?: string;
}

const TICK = 4;
const AXIS_GAP = 6;
const MIN_PLOT_FRACTION = 0.4;

export function tickCountFor(plotHeight: number): number {
    return Math.max(2, Math.min(10, Math.floor(plotHeight / 45)));
}

function measureAxis(spec: AxisSpec, s: SeriesModel, plotHeight: number, fontPx: number, showTitle: boolean, locale?: string) {
    const scale = scaleLinear().domain(spec.domain);
    const ticks = scale.ticks(tickCountFor(plotHeight));
    const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : Math.abs(spec.domain[1] - spec.domain[0]);
    const format = axisTickFormatter(s, spec.domain, step, locale);
    let maxW = 0;
    for (const t of ticks) maxW = Math.max(maxW, measureText(format(t), fontPx));
    const width = Math.ceil(TICK + 3 + maxW + (showTitle ? fontPx + 6 : 0) + AXIS_GAP);
    return { ticks, format, width };
}

export function computeLayout(input: LayoutInput): ChartLayout {
    const { width, height, settings } = input;
    const legendFont = ptToPx(settings.legend.fontSize);
    const pad = 4;

    const legend = settings.legend.show && input.legendItems.length
        ? layoutLegend(input.legendItems, Math.max(0, width - 2 * pad), legendFont)
        : { items: [], height: 0, rowHeight: 0 };

    const xFont = ptToPx(settings.categoryAxis.fontSize);
    const yFont = ptToPx(settings.valueAxes.fontSize);
    const warnH = input.hasWarnings ? Math.ceil(yFont + 6) : 0;

    const topY = pad + (settings.legend.position === "top" ? legend.height : 0);
    const bottomReserved = pad + (settings.legend.position === "bottom" ? legend.height : 0) + warnH;

    const n = input.categoryLabels.length;
    const xFontLine = xFont + 6;
    let xAxisHeight = settings.categoryAxis.show && n > 0 ? xFontLine : 0;

    let axisSpecs = settings.valueAxes.show ? input.axes.slice() : [];
    let droppedAxes = 0;
    let axes: AxisLayout[] = [];
    let plotX = pad;
    let plotW = width - 2 * pad;
    let plotH = height - topY - bottomReserved - xAxisHeight;
    let xAxis: XAxisLayout = { show: false, rotated: false, step: 1, height: 0, maxLabelWidth: 0, fontPx: xFont };

    // Two passes: axis widths depend on plot height (tick count), plot height depends on x-axis
    // label rotation, which depends on plot width.
    for (let pass = 0; pass < 2; pass++) {
        plotH = Math.max(10, height - topY - bottomReserved - xAxisHeight);
        let measured = axisSpecs.map(spec => ({
            spec,
            ...measureAxis(spec, input.seriesByKey.get(spec.seriesKey)!, plotH, yFont, settings.valueAxes.showTitles, input.locale),
        }));
        // Drop outermost axes until the plot keeps at least MIN_PLOT_FRACTION of the width.
        droppedAxes = (settings.valueAxes.show ? input.axes.length : 0) - axisSpecs.length;
        while (measured.length && measured.reduce((a, m) => a + m.width, 0) > width * (1 - MIN_PLOT_FRACTION)) {
            measured = measured.slice(0, -1);
            droppedAxes++;
        }
        axisSpecs = measured.map(m => m.spec);

        const leftW = measured.filter(m => m.spec.side === "left").reduce((a, m) => a + m.width, 0);
        const rightW = measured.filter(m => m.spec.side === "right").reduce((a, m) => a + m.width, 0);
        plotX = pad + leftW;
        plotW = Math.max(10, width - 2 * pad - leftW - rightW);

        // stack: first axis of a side is closest to the plot
        axes = [];
        let lx = plotX;
        let rx = plotX + plotW;
        for (const m of measured) {
            if (m.spec.side === "left") {
                axes.push({ spec: m.spec, x: lx, width: m.width, ticks: m.ticks, format: m.format });
                lx -= m.width;
            } else {
                axes.push({ spec: m.spec, x: rx, width: m.width, ticks: m.ticks, format: m.format });
                rx += m.width;
            }
        }

        // category axis
        if (settings.categoryAxis.show && n > 0) {
            const band = plotW / n;
            let maxLabelWidth = 0;
            for (const l of input.categoryLabels) maxLabelWidth = Math.max(maxLabelWidth, measureText(l, xFont));
            if (maxLabelWidth + 6 <= band) {
                xAxis = { show: true, rotated: false, step: 1, height: xFontLine, maxLabelWidth, fontPx: xFont };
            } else {
                const maxRotatedH = Math.max(xFontLine, height * 0.28);
                const diag = Math.min(maxLabelWidth, (maxRotatedH - xFont) / 0.7071);
                const step = Math.max(1, Math.ceil((xFont * 1.3) / Math.max(band, 0.0001)));
                xAxis = {
                    show: true, rotated: true, step,
                    height: Math.ceil(diag * 0.7071 + xFont + 6),
                    maxLabelWidth: diag, fontPx: xFont,
                };
            }
            xAxisHeight = xAxis.height;
        } else {
            xAxis = { show: false, rotated: false, step: 1, height: 0, maxLabelWidth: 0, fontPx: xFont };
            xAxisHeight = 0;
        }
    }
    plotH = Math.max(10, height - topY - bottomReserved - xAxisHeight);

    // Final tick computation for the real plot height
    axes = axes.map(a => {
        const m = measureAxis(a.spec, input.seriesByKey.get(a.spec.seriesKey)!, plotH, yFont, settings.valueAxes.showTitles, input.locale);
        return { ...a, ticks: m.ticks, format: m.format };
    });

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
        xAxis,
        xBand,
        warningsY: topY + plotH + xAxisHeight + yFont + 2,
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
