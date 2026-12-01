/**
 * SVG drawing with D3 data joins. All value → pixel mapping goes through geometry.ts, which uses one
 * scale per series; nothing here shares a value space between series.
 */
import { select, Selection } from "d3-selection";
import { line as d3line } from "d3-shape";
import { scaleBand } from "d3-scale";
import { ChartModel, SeriesKind, SeriesModel } from "../data/types";
import { ResolvedScale } from "../scales/scaleResolver";
import { axisSettingsFor, ChartLayout, categoryIndexAt, LEGEND_CHECK, LEGEND_SWATCH, LEGEND_TEXT_X, LegendPanelLayout } from "./layout";
import { columnGeometry, labelStep, lineGeometry, Pt, seriesScale } from "./geometry";
import { NumberFormatter } from "../utils/format";
import { FONT_FAMILY, measureText, ptToPx, truncate } from "../utils/textMeasure";

export interface RenderState {
    model: ChartModel;
    visible: SeriesModel[];
    scales: Map<string, ResolvedScale>;
    layout: ChartLayout;
    selected: Set<number>;
    warnings: string[];
    formatters: Map<string, NumberFormatter>;
    textColor: string;
}

export interface RenderCallbacks {
    onLegendClick(key: string, kind: SeriesKind): void;
    onCategoryClick(index: number, multiSelect: boolean): void;
    onBackgroundClick(): void;
    onHover(index: number, e: MouseEvent): void;
    onLeave(): void;
    onContextMenu(index: number, e: MouseEvent): void;
}

type G = Selection<SVGGElement, unknown, null, undefined>;

let clipCounter = 0;

export class Renderer {
    private svg: Selection<SVGSVGElement, unknown, null, undefined>;
    private clipRect: Selection<SVGRectElement, unknown, null, undefined>;
    private grid: G;
    private plot: G;
    private hoverBand: Selection<SVGRectElement, unknown, null, undefined>;
    private columns: G;
    private lines: G;
    private indicators: G;
    private labels: G;
    private axes: G;
    private xAxis: G;
    private overlay: Selection<SVGRectElement, unknown, null, undefined>;
    private legend: G;
    private warnings: Selection<SVGTextElement, unknown, null, undefined>;
    private clipId: string;
    private state: RenderState | null = null;
    private focusIndex = -1;

    constructor(root: HTMLElement, private callbacks: RenderCallbacks) {
        this.clipId = `msc-clip-${++clipCounter}`;
        this.svg = select(root).append("svg").classed("msc-root", true).style("font-family", FONT_FAMILY);
        this.clipRect = this.svg.append("defs").append("clipPath").attr("id", this.clipId).append("rect");
        this.grid = this.svg.append("g").classed("msc-grid", true);
        this.plot = this.svg.append("g").classed("msc-plot", true);
        this.hoverBand = this.plot.append("rect").classed("msc-hover", true).attr("fill", "currentColor")
            .attr("opacity", 0).style("pointer-events", "none");
        const clipped = this.plot.append("g").attr("clip-path", `url(#${this.clipId})`);
        this.columns = clipped.append("g").classed("msc-columns", true);
        this.lines = clipped.append("g").classed("msc-lines", true);
        this.indicators = this.plot.append("g").classed("msc-indicators", true);
        this.labels = this.plot.append("g").classed("msc-labels", true).style("pointer-events", "none");
        this.axes = this.svg.append("g").classed("msc-axes", true);
        this.xAxis = this.svg.append("g").classed("msc-xaxis", true);
        this.overlay = this.plot.append("rect").classed("msc-overlay", true).attr("fill", "transparent")
            .attr("tabindex", 0).attr("role", "application")
            .attr("aria-label", "Chart. Use left and right arrow keys to move between categories, Enter to select, Escape to clear.");
        this.legend = this.svg.append("g").classed("msc-legend", true);
        this.warnings = this.svg.append("text").classed("msc-warnings", true);
        this.bindOverlay();
    }

    clear(): void {
        this.state = null;
        this.svg.attr("width", 0).attr("height", 0);
        for (const g of [this.grid, this.columns, this.lines, this.indicators, this.labels, this.axes, this.xAxis, this.legend]) {
            g.selectAll("*").remove();
        }
        this.warnings.text("");
    }

    render(state: RenderState): void {
        this.state = state;
        if (this.focusIndex >= state.model.category.labels.length) this.focusIndex = -1;
        const { layout } = state;
        const { plot } = layout;
        this.svg.attr("width", layout.width).attr("height", layout.height).style("color", state.textColor);
        this.clipRect.attr("x", 0).attr("y", -1).attr("width", plot.w).attr("height", plot.h + 2);
        this.plot.attr("transform", `translate(${plot.x},${plot.y})`);
        this.overlay.attr("width", plot.w).attr("height", plot.h);
        this.hoverBand.attr("opacity", 0);

        this.renderGrid(state);
        this.renderColumns(state);
        this.renderLines(state);
        this.renderLabels(state);
        this.renderAxes(state);
        this.renderXAxis(state);
        this.renderLegend(state);
        this.renderWarnings(state);
    }

    showHover(index: number): void {
        const st = this.state;
        if (!st || index < 0) {
            this.hoverBand.attr("opacity", 0);
            return;
        }
        const step = st.layout.xBand.step();
        const x = (st.layout.xBand(index) ?? 0) - (step - st.layout.xBand.bandwidth()) / 2;
        this.hoverBand.attr("x", x).attr("y", 0).attr("width", step).attr("height", st.layout.plot.h).attr("opacity", 0.06);
    }

    // ---------------------------------------------------------------- helpers

    private categoryOpacity(st: RenderState, i: number): number {
        return st.selected.size === 0 || st.selected.has(i) ? 1 : 0.35;
    }

    private domainOf(st: RenderState, key: string): [number, number] {
        return st.scales.get(key)!.domain;
    }

    private bindOverlay(): void {
        const idx = (e: MouseEvent): number => {
            if (!this.state) return -1;
            const rect = (this.overlay.node() as SVGRectElement).getBoundingClientRect();
            return categoryIndexAt(this.state.layout.xBand, e.clientX - rect.left);
        };
        this.overlay
            .on("mousemove", (e: MouseEvent) => {
                const i = idx(e);
                this.showHover(i);
                if (i >= 0) this.callbacks.onHover(i, e);
                else this.callbacks.onLeave();
            })
            .on("mouseleave", () => {
                this.showHover(-1);
                this.callbacks.onLeave();
            })
            .on("click", (e: MouseEvent) => {
                const i = idx(e);
                if (i >= 0) this.callbacks.onCategoryClick(i, e.ctrlKey || e.metaKey || e.shiftKey);
                else this.callbacks.onBackgroundClick();
            })
            .on("contextmenu", (e: MouseEvent) => {
                e.preventDefault();
                this.callbacks.onContextMenu(idx(e), e);
            });
        this.overlay.on("keydown", (e: KeyboardEvent) => {
            const n = this.state?.model.category.labels.length ?? 0;
            if (!n) return;
            let i = this.focusIndex;
            switch (e.key) {
                case "ArrowRight": i = Math.min(n - 1, i + 1); break;
                case "ArrowLeft": i = i < 0 ? 0 : Math.max(0, i - 1); break;
                case "Home": i = 0; break;
                case "End": i = n - 1; break;
                case "Enter":
                case " ":
                    if (i >= 0) this.callbacks.onCategoryClick(i, e.ctrlKey || e.metaKey || e.shiftKey);
                    e.preventDefault();
                    return;
                case "Escape":
                    this.callbacks.onBackgroundClick();
                    return;
                default:
                    return;
            }
            e.preventDefault();
            this.focusIndex = i;
            this.showHover(i);
            this.overlay.attr("aria-valuetext", this.state!.model.category.labels[i]);
        });
        this.overlay.on("blur", () => this.showHover(-1));
        this.svg.on("click", (e: MouseEvent) => {
            if (e.target === this.svg.node()) this.callbacks.onBackgroundClick();
        });
    }

    private renderGrid(st: RenderState): void {
        // Gridlines come from an internal series scale (layout.grid), not from a visible axis,
        // so they remain correct when axes are hidden.
        const g = st.model.settings.gridlines;
        const grid = st.layout.grid;
        const y = grid ? seriesScale(grid.domain, st.layout.plot.h) : null;
        const dash = g.style === "dashed" ? `${g.thickness * 4},${g.thickness * 3}` : g.style === "dotted" ? `${g.thickness},${g.thickness * 2}` : null;
        this.grid.attr("transform", `translate(${st.layout.plot.x},${st.layout.plot.y})`);
        this.grid.selectAll<SVGLineElement, number>("line")
            .data(grid ? grid.ticks : [])
            .join("line")
            .classed("msc-gridline", true)
            .attr("x1", 0).attr("x2", st.layout.plot.w)
            .attr("y1", t => Math.round(y!(t)) + 0.5).attr("y2", t => Math.round(y!(t)) + 0.5)
            .attr("stroke", g.color).attr("stroke-width", g.thickness)
            .attr("stroke-dasharray", dash);
    }

    private columnSeries(st: RenderState): SeriesModel[] {
        return st.visible.filter(s => s.kind === "column");
    }

    private renderColumns(st: RenderState): void {
        const cols = this.columnSeries(st);
        const xBand = st.layout.xBand;
        const inner = scaleBand<string>().domain(cols.map(c => c.key)).range([0, xBand.bandwidth()])
            .paddingInner(cols.length > 1 ? 0.08 : 0);
        const plotH = st.layout.plot.h;
        const dim = st.model.hasHighlights;

        const groups = this.columns.selectAll<SVGGElement, SeriesModel>("g.msc-col-series")
            .data(cols, d => d.key)
            .join("g").classed("msc-col-series", true)
            .attr("data-key", d => d.key)
            .attr("fill", d => d.settings.color)
            .attr("fill-opacity", d => 1 - d.settings.transparency / 100);

        groups.each((s, i, nodes) => {
            const g = select(nodes[i]);
            const bars = columnGeometry(s, this.domainOf(st, s.key), xBand, inner(s.key) ?? 0, inner.bandwidth(), plotH);
            g.selectAll<SVGRectElement, (typeof bars)[number]>("rect.msc-bar")
                .data(bars, d => String(d.index))
                .join("rect").classed("msc-bar", true)
                .attr("x", d => d.x).attr("y", d => d.y)
                .attr("width", d => Math.max(0, d.w)).attr("height", d => Math.max(0, d.h))
                .attr("data-index", d => d.index)
                .attr("opacity", d => this.categoryOpacity(st, d.index) * (dim ? 0.4 : 1));
            g.selectAll<SVGRectElement, (typeof bars)[number]>("rect.msc-bar-hl")
                .data(dim ? bars.filter(b => b.hl && b.hl.h > 0) : [], d => String(d.index))
                .join("rect").classed("msc-bar-hl", true)
                .attr("x", d => d.x).attr("y", d => d.hl!.y)
                .attr("width", d => Math.max(0, d.w)).attr("height", d => d.hl!.h)
                .attr("opacity", d => this.categoryOpacity(st, d.index));
        });

        // out-of-range indicators for columns
        const ind: { x: number; up: boolean; color: string; key: string }[] = [];
        for (const s of cols) {
            if (s.settings.outOfRange !== "clip") continue;
            for (const b of columnGeometry(s, this.domainOf(st, s.key), xBand, inner(s.key) ?? 0, inner.bandwidth(), plotH)) {
                if (b.position !== "inside") ind.push({ x: b.x + b.w / 2, up: b.position === "above", color: s.settings.color, key: s.key });
            }
        }
        this.drawIndicators("col", ind, plotH);
    }

    private drawIndicators(kind: string, ind: { x: number; up: boolean; color: string; key: string }[], plotH: number): void {
        const size = 5;
        this.indicators.selectAll<SVGPathElement, (typeof ind)[number]>(`path.msc-ind-${kind}`)
            .data(ind)
            .join("path").classed(`msc-ind-${kind}`, true).classed("msc-indicator", true)
            .attr("data-key", d => d.key)
            .attr("d", d => d.up
                ? `M${d.x - size},${size + 1}L${d.x},1L${d.x + size},${size + 1}Z`
                : `M${d.x - size},${plotH - size - 1}L${d.x},${plotH - 1}L${d.x + size},${plotH - size - 1}Z`)
            .attr("fill", d => d.color)
            .attr("stroke", "#fff").attr("stroke-width", 0.75);
    }

    private renderLines(st: RenderState): void {
        const lines = st.visible.filter(s => s.kind === "line");
        const plotH = st.layout.plot.h;
        const xBand = st.layout.xBand;
        const gen = d3line<Pt>().x(p => p.x).y(p => p.y);
        const dim = st.model.hasHighlights;
        const ind: { x: number; up: boolean; color: string; key: string }[] = [];

        const groups = this.lines.selectAll<SVGGElement, SeriesModel>("g.msc-line-series")
            .data(lines, d => d.key)
            .join("g").classed("msc-line-series", true).attr("data-key", d => d.key);

        groups.each((s, i, nodes) => {
            const g = select(nodes[i]);
            const geo = lineGeometry(s, this.domainOf(st, s.key), xBand, plotH);
            const alpha = 1 - s.settings.transparency / 100;
            const w = s.settings.lineWidth;
            const dash = s.settings.lineStyle === "dashed" ? `${w * 3},${w * 2}` : s.settings.lineStyle === "dotted" ? `0,${w * 2}` : null;
            g.selectAll<SVGPathElement, Pt[]>("path.msc-line")
                .data(geo.paths)
                .join("path").classed("msc-line", true)
                .attr("d", p => gen(p))
                .attr("fill", "none")
                .attr("stroke", s.settings.color)
                .attr("stroke-width", w)
                .attr("stroke-opacity", alpha * (dim ? 0.35 : st.selected.size ? 0.6 : 1))
                .attr("stroke-linecap", s.settings.lineStyle === "dotted" ? "round" : "butt")
                .attr("stroke-linejoin", "round")
                .attr("stroke-dasharray", dash);

            const hlGeo = dim && s.highlights
                ? lineGeometry(s, this.domainOf(st, s.key), xBand, plotH, s.highlights)
                : null;
            g.selectAll<SVGPathElement, Pt[]>("path.msc-line-hl")
                .data(hlGeo ? hlGeo.paths : [])
                .join("path").classed("msc-line-hl", true)
                .attr("d", p => gen(p))
                .attr("fill", "none")
                .attr("stroke", s.settings.color)
                .attr("stroke-width", w)
                .attr("stroke-opacity", alpha)
                .attr("stroke-linecap", s.settings.lineStyle === "dotted" ? "round" : "butt")
                .attr("stroke-linejoin", "round")
                .attr("stroke-dasharray", dash);

            const showMarkers = s.settings.showMarkers && xBand.step() >= Math.min(s.settings.markerSize, 6);
            const markers = showMarkers ? geo.points.filter(p => p.position === "inside") : [];
            const r = s.settings.markerSize / 2;
            g.selectAll<SVGCircleElement, (typeof markers)[number]>("circle.msc-marker")
                .data(markers, d => String(d.index))
                .join("circle").classed("msc-marker", true)
                .attr("cx", d => d.x).attr("cy", d => d.y).attr("r", r)
                .attr("data-index", d => d.index)
                .attr("fill", s.settings.color)
                .attr("stroke", "#fff").attr("stroke-width", 1)
                .attr("opacity", d => {
                    const hlDim = dim && s.highlights && (s.highlights[d.index] === null || s.highlights[d.index] === undefined) ? 0.35 : (dim ? 0.35 : 1);
                    return alpha * this.categoryOpacity(st, d.index) * hlDim;
                });

            const hlMarkers = showMarkers && hlGeo ? hlGeo.points.filter(p => p.position === "inside") : [];
            g.selectAll<SVGCircleElement, (typeof hlMarkers)[number]>("circle.msc-marker-hl")
                .data(hlMarkers, d => String(d.index))
                .join("circle").classed("msc-marker-hl", true)
                .attr("cx", d => d.x).attr("cy", d => d.y).attr("r", r)
                .attr("data-index", d => d.index)
                .attr("fill", s.settings.color)
                .attr("stroke", "#fff").attr("stroke-width", 1)
                .attr("opacity", d => alpha * this.categoryOpacity(st, d.index));

            if (s.settings.outOfRange === "clip") {
                for (const p of geo.points) {
                    if (p.position !== "inside") ind.push({ x: p.x, up: p.position === "above", color: s.settings.color, key: s.key });
                }
            }
        });
        this.drawIndicators("line", ind, plotH);
    }

    private renderLabels(st: RenderState): void {
        const plotW = st.layout.plot.w;
        const plotH = st.layout.plot.h;
        const xBand = st.layout.xBand;
        type PlacedBox = { x1: number; y1: number; x2: number; y2: number };
        type LabelItem = {
            key: string; kind: SeriesKind; x: number; y: number; text: string;
            fontPx: number; color: string; bold: boolean; showBg: boolean; bgColor: string; w: number;
        };
        const placed: PlacedBox[] = [];
        const all: LabelItem[] = [];
        const cols = this.columnSeries(st);
        const inner = scaleBand<string>().domain(cols.map(c => c.key)).range([0, xBand.bandwidth()])
            .paddingInner(cols.length > 1 ? 0.08 : 0);

        const overlaps = (b: PlacedBox) =>
            placed.some(p => !(b.x2 + 2 < p.x1 || b.x1 - 2 > p.x2 || b.y2 + 1 < p.y1 || b.y1 - 1 > p.y2));

        const tryPlace = (item: LabelItem): boolean => {
            const halfW = item.w / 2;
            const x = Math.min(Math.max(halfW + 1, item.x), Math.max(halfW + 1, plotW - halfW - 1));
            const y = Math.min(plotH - 2, Math.max(item.fontPx, item.y));
            const box: PlacedBox = { x1: x - halfW, y1: y - item.fontPx, x2: x + halfW, y2: y + 2 };
            if (overlaps(box)) return false;
            placed.push(box);
            all.push({ ...item, x, y });
            return true;
        };

        for (const s of st.visible) {
            const dl = s.kind === "column" ? st.model.settings.columnDataLabels : st.model.settings.lineDataLabels;
            const show = s.settings.showLabels !== null ? s.settings.showLabels : dl.show;
            if (!show) continue;

            const fontSizePt = s.settings.labelFontSize > 0 ? s.settings.labelFontSize : dl.fontSize;
            const fontPx = ptToPx(fontSizePt);
            const baseColor = s.settings.labelColor || dl.color;
            const pos = s.settings.labelPosition !== "auto" ? s.settings.labelPosition : dl.position;
            const f = st.formatters.get(s.key)!;
            const domain = this.domainOf(st, s.key);
            const yScale = seriesScale(domain, plotH);

            if (s.kind === "column") {
                if (inner.bandwidth() < 4) continue;
                for (const b of columnGeometry(s, domain, xBand, inner(s.key) ?? 0, inner.bandwidth(), plotH)) {
                    const hlVal = st.model.hasHighlights && s.highlights ? s.highlights[b.index] : undefined;
                    if (st.model.hasHighlights && s.highlights && (hlVal === null || hlVal === undefined)) continue;
                    const displayVal = hlVal !== undefined && hlVal !== null ? hlVal : b.value;
                    const text = f(displayVal, b.index);
                    const w = measureText(text, fontPx);
                    const barY = b.hl && hlVal !== undefined && hlVal !== null ? b.hl.y : b.y;
                    const barH = b.hl && hlVal !== undefined && hlVal !== null ? b.hl.h : b.h;
                    const negative = displayVal < 0 && yScale(displayVal) > yScale(0);
                    const fitsInside = barH >= fontPx + 6 && b.w >= Math.min(w, 16);

                    let ty: number;
                    let inside = false;
                    if (pos === "insideEnd" && fitsInside) {
                        ty = negative ? barY + barH - 4 : barY + fontPx + 2;
                        inside = true;
                    } else if (pos === "insideCenter" && fitsInside) {
                        ty = barY + barH / 2 + fontPx * 0.35;
                        inside = true;
                    } else if (pos === "insideBase" && fitsInside) {
                        ty = negative ? barY + fontPx + 2 : barY + barH - 4;
                        inside = true;
                    } else if ((pos === "auto" || pos === "outsideEnd") && !negative && barY < fontPx + 4 && fitsInside) {
                        ty = barY + fontPx + 2;
                        inside = true;
                    } else {
                        ty = negative ? barY + barH + fontPx + 1 : barY - 4;
                    }

                    const color = inside && !s.settings.labelColor ? "#FFFFFF" : baseColor;
                    tryPlace({
                        key: s.key, kind: s.kind, x: b.x + b.w / 2, y: ty, text, fontPx,
                        color, bold: dl.bold, showBg: inside ? false : dl.showBackground, bgColor: dl.backgroundColor, w,
                    });
                }
            } else {
                const geo = lineGeometry(
                    s, domain, xBand, plotH,
                    st.model.hasHighlights && s.highlights ? s.highlights : undefined,
                );
                const r = s.settings.markerSize / 2;
                for (const p of geo.points) {
                    if (p.position !== "inside") continue;
                    const text = f(p.value, p.index);
                    const w = measureText(text, fontPx);
                    const yAbove = p.y - r - 5;
                    const yBelow = p.y + r + fontPx + 2;
                    const yCenter = p.y + fontPx * 0.35;

                    const itemBase = {
                        key: s.key, kind: s.kind, x: p.x, text, fontPx,
                        color: baseColor, bold: dl.bold, showBg: dl.showBackground, bgColor: dl.backgroundColor, w,
                    };
                    if (pos === "below") tryPlace({ ...itemBase, y: yBelow });
                    else if (pos === "center") tryPlace({ ...itemBase, y: yCenter });
                    else if (pos === "above") tryPlace({ ...itemBase, y: yAbove });
                    else {
                        // auto: prefer above unless near top edge or colliding, then try below
                        const preferBelow = yAbove < fontPx;
                        if (!tryPlace({ ...itemBase, y: preferBelow ? yBelow : yAbove })) {
                            tryPlace({ ...itemBase, y: preferBelow ? yAbove : yBelow });
                        }
                    }
                }
            }
        }

        const bgItems = all.filter(d => d.showBg);
        this.labels.selectAll<SVGRectElement, LabelItem>("rect.msc-label-bg")
            .data(bgItems)
            .join("rect").classed("msc-label-bg", true)
            .attr("x", d => d.x - d.w / 2 - 2)
            .attr("y", d => d.y - d.fontPx + 1)
            .attr("width", d => d.w + 4)
            .attr("height", d => d.fontPx + 3)
            .attr("rx", 2)
            .attr("fill", d => d.bgColor)
            .attr("opacity", 0.85);

        this.labels.selectAll<SVGTextElement, LabelItem>("text.msc-label")
            .data(all)
            .join("text").classed("msc-label", true)
            .attr("data-key", d => d.key)
            .attr("x", d => d.x).attr("y", d => d.y)
            .attr("text-anchor", "middle")
            .attr("font-size", d => d.fontPx)
            .attr("font-weight", d => (d.bold ? 700 : 400))
            .attr("fill", d => d.color)
            .attr("paint-order", d => (d.showBg ? null : "stroke"))
            .attr("stroke", d => (d.showBg ? null : "#FFFFFF"))
            .attr("stroke-width", d => (d.showBg ? null : 2.5))
            .attr("stroke-linejoin", d => (d.showBg ? null : "round"))
            .text(d => d.text);
    }

    private renderAxes(st: RenderState): void {
        const { layout } = st;
        const plotY = layout.plot.y;
        const plotH = layout.plot.h;

        const groups = this.axes.selectAll<SVGGElement, (typeof layout.axes)[number]>("g.msc-axis")
            .data(layout.axes, d => d.spec.seriesKey)
            .join("g").classed("msc-axis", true)
            .attr("data-key", d => d.spec.seriesKey)
            .attr("data-kind", d => d.spec.kind)
            .attr("data-side", d => d.spec.side)
            .attr("transform", d => `translate(${d.x},${plotY})`);

        groups.each((a, i, nodes) => {
            const g = select(nodes[i]);
            const s = axisSettingsFor(st.model.settings, a.spec.kind);
            const fontPx = ptToPx(s.fontSize);
            const titlePx = ptToPx(s.titleFontSize);
            const textColor = s.useSeriesColor ? a.spec.color : s.color;
            const lineColor = s.useSeriesColor ? a.spec.color : s.lineColor;
            const dir = a.spec.side === "left" ? -1 : 1;
            // Same per-series scale as the series itself: the axis is only a view of it.
            const y = seriesScale(a.spec.domain, plotH);

            g.selectAll("line.msc-axis-line").data(s.showLine ? [0] : []).join("line").classed("msc-axis-line", true)
                .attr("x1", 0).attr("x2", 0).attr("y1", 0).attr("y2", plotH)
                .attr("stroke", lineColor).attr("stroke-width", 1.5);
            g.selectAll<SVGLineElement, number>("line.msc-tick").data(s.showTicks ? a.ticks : []).join("line").classed("msc-tick", true)
                .attr("x1", 0).attr("x2", dir * 4)
                .attr("y1", t => y(t)).attr("y2", t => y(t))
                .attr("stroke", lineColor);
            g.selectAll<SVGTextElement, number>("text.msc-tick-label").data(s.showLabels ? a.ticks : []).join("text").classed("msc-tick-label", true)
                .attr("x", dir * a.labelOffset).attr("y", t => y(t)).attr("dy", "0.32em")
                .attr("text-anchor", dir < 0 ? "end" : "start")
                .attr("font-size", fontPx).attr("fill", textColor)
                .text(t => a.format(t));
            const titleX = dir * (a.width - titlePx / 2 - 6);
            const title = s.showTitle ? [truncate(a.spec.title, plotH, titlePx)] : [];
            g.selectAll<SVGTextElement, string>("text.msc-axis-title").data(title).join("text").classed("msc-axis-title", true)
                .attr("transform", `translate(${titleX},${plotH / 2}) rotate(${dir < 0 ? -90 : 90})`)
                .attr("text-anchor", "middle").attr("dy", "0.32em")
                .attr("font-size", titlePx).attr("font-weight", 600).attr("fill", textColor)
                .text(t => t);
        });
    }

    private renderXAxis(st: RenderState): void {
        const { layout } = st;
        const xa = layout.xAxis;
        const s = st.model.settings.categoryAxis;
        this.xAxis.attr("transform", `translate(${layout.plot.x},${layout.plot.y + layout.plot.h})`);
        const n = st.model.category.labels.length;
        const shown = xa.show ? Array.from({ length: n }, (_, i) => i).filter(i => i % xa.step === 0) : [];
        const half = layout.xBand.bandwidth() / 2;
        const tick = xa.show && s.showTicks ? 4 : 0;
        const cx = (i: number) => (layout.xBand(i) ?? 0) + half;

        this.xAxis.selectAll<SVGLineElement, number>("line.msc-x-baseline").data(xa.show && s.showLine ? [0] : []).join("line")
            .classed("msc-x-baseline", true)
            .attr("x1", 0).attr("x2", layout.plot.w).attr("y1", 0.5).attr("y2", 0.5)
            .attr("stroke", s.lineColor);
        this.xAxis.selectAll<SVGLineElement, number>("line.msc-x-tick").data(tick ? shown : []).join("line")
            .classed("msc-x-tick", true)
            .attr("x1", i => cx(i)).attr("x2", i => cx(i)).attr("y1", 0).attr("y2", tick)
            .attr("stroke", s.lineColor);
        this.xAxis.selectAll<SVGTextElement, number>("text.msc-x-label")
            .data(xa.showLabels ? shown : [])
            .join("text").classed("msc-x-label", true)
            .attr("font-size", xa.fontPx)
            .attr("fill", s.color)
            .attr("text-anchor", xa.angle ? "end" : "middle")
            .attr("dy", xa.angle === 90 ? "0.32em" : null)
            .attr("transform", i => xa.angle
                ? `translate(${cx(i)},${tick + (xa.angle === 90 ? 4 : xa.fontPx)}) rotate(-${xa.angle})`
                : `translate(${cx(i)},${tick + xa.fontPx + 3})`)
            .text(i => truncate(st.model.category.labels[i], xa.angle ? xa.maxLabelWidth : Math.max(xa.maxLabelWidth, layout.xBand.step()), xa.fontPx));
        this.xAxis.selectAll<SVGTextElement, string>("text.msc-x-title")
            .data(xa.titleY !== null ? [xa.titleText] : [])
            .join("text").classed("msc-x-title", true)
            .attr("x", layout.plot.w / 2).attr("y", xa.titleY ?? 0)
            .attr("text-anchor", "middle")
            .attr("font-size", xa.titleFontPx).attr("font-weight", 600).attr("fill", s.titleColor)
            .text(t => truncate(t, layout.plot.w, xa.titleFontPx));
    }

    /**
     * Two independent checkbox-style legend panels (Column Legend and Line Legend):
     * a click (no Ctrl needed) switches one series on/off locally within its own family and leaves every other
     * item and the other legend panel untouched. Nothing here calls the selection manager.
     */
    private renderLegend(st: RenderState): void {
        const l = st.layout.legend;
        const fs = st.model.settings.legend;
        const fontPx = ptToPx(fs.fontSize);
        this.legend.attr("transform", `translate(4,${l.y})`);

        const panels = this.legend.selectAll<SVGGElement, LegendPanelLayout>("g.msc-legend-panel")
            .data(l.panels, p => p.kind)
            .join(enter => {
                const g = enter.append("g").classed("msc-legend-panel", true);
                g.append("text").classed("msc-legend-panel-title", true);
                return g;
            })
            .attr("class", p => `msc-legend-panel msc-legend-${p.kind}`)
            .attr("data-legend-kind", p => p.kind)
            .attr("transform", p => `translate(0,${p.y})`);

        panels.select<SVGTextElement>("text.msc-legend-panel-title")
            .attr("x", 0).attr("y", p => p.rowHeight / 2).attr("dy", "0.32em")
            .attr("font-size", fontPx).attr("font-weight", 600).attr("fill", fs.color)
            .text(p => p.title);

        const items = panels.selectAll<SVGGElement, LegendPanelLayout["items"][number]>("g.msc-legend-item")
            .data(p => p.items.map(it => ({ ...it, _panelKind: p.kind, _rowHeight: p.rowHeight })), d => d.key)
            .join(enter => {
                const g = enter.append("g").classed("msc-legend-item", true).style("cursor", "pointer");
                g.append("rect").classed("msc-legend-hit", true).attr("fill", "transparent");
                g.append("g").classed("msc-legend-swatch", true);
                g.append("text").classed("msc-legend-text", true);
                return g;
            })
            .classed("msc-legend-control", d => d.kind === "control")
            .attr("data-key", d => d.key)
            .attr("data-panel", d => d._panelKind)
            .attr("transform", d => `translate(${d.x},${d.y})`)
            .attr("opacity", d => (d.hidden && d.kind !== "control" ? 0.55 : 1))
            .attr("tabindex", 0)
            .attr("role", d => (d.kind === "control" ? "button" : "checkbox"))
            .attr("aria-checked", d => (d.kind === "control" ? null : String(!d.hidden)))
            .attr("aria-label", d => (d.kind === "control"
                ? `${d.name === "All" ? "Show" : "Hide"} all ${d._panelKind} series`
                : `${d.name} (${d.kind}). ${d.hidden ? "Hidden" : "Shown"}. Press Enter or Space to ${d.hidden ? "show" : "hide"}.`))
            .on("click", (e: MouseEvent, d) => {
                e.stopPropagation();
                this.callbacks.onLegendClick(d.key, d._panelKind);
            })
            .on("keydown", (e: KeyboardEvent, d) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    this.callbacks.onLegendClick(d.key, d._panelKind);
                }
            });
        items.select<SVGRectElement>("rect.msc-legend-hit").attr("width", d => d.w).attr("height", d => d._rowHeight);
        items.select<SVGTextElement>("text.msc-legend-text")
            .attr("x", d => (d.kind === "control" ? 5 : LEGEND_TEXT_X)).attr("y", d => d._rowHeight / 2).attr("dy", "0.32em")
            .attr("font-size", fontPx).attr("fill", fs.color)
            .attr("font-weight", d => (d.kind === "control" ? 600 : null))
            .attr("text-decoration", d => (d.kind === "control" ? "underline" : null))
            .text(d => d.label);
        items.select<SVGGElement>("g.msc-legend-swatch").each((d, i, nodes) => {
            const g = select(nodes[i]);
            g.selectAll("*").remove();
            if (d.kind === "control") return;
            const cy = d._rowHeight / 2;
            g.append("rect").classed("msc-legend-check", true)
                .attr("x", 0.5).attr("y", cy - LEGEND_CHECK / 2).attr("width", LEGEND_CHECK).attr("height", LEGEND_CHECK).attr("rx", 2)
                .attr("stroke", d.hidden ? fs.color : d.color).attr("stroke-width", 1)
                .attr("fill", d.hidden ? "transparent" : d.color)
                .attr("data-checked", String(!d.hidden));
            if (!d.hidden) {
                g.append("path").classed("msc-legend-tick", true)
                    .attr("d", `M2.5,${cy} l2.5,2.5 l4.5,-5`)
                    .attr("fill", "none").attr("stroke", "#FFFFFF").attr("stroke-width", 1.6);
            }
            const x0 = LEGEND_CHECK + 4;
            if (d.kind === "column") {
                g.append("rect").attr("x", x0 + 2).attr("y", cy - 5).attr("width", 10).attr("height", 10).attr("rx", 1).attr("fill", d.color);
            } else {
                g.append("line").attr("x1", x0).attr("x2", x0 + LEGEND_SWATCH).attr("y1", cy).attr("y2", cy)
                    .attr("stroke", d.color).attr("stroke-width", 2);
                g.append("circle").attr("cx", x0 + LEGEND_SWATCH / 2).attr("cy", cy).attr("r", 3).attr("fill", d.color);
            }
        });
    }

    private renderWarnings(st: RenderState): void {
        const fontPx = ptToPx(9);
        const text = st.warnings.length ? `⚠ ${st.warnings.join("  •  ")}` : "";
        this.warnings
            .attr("x", 4).attr("y", st.layout.warningsY)
            .attr("font-size", fontPx).attr("fill", "#A4262C")
            .text(truncate(text, st.layout.width - 8, fontPx));
        this.warnings.selectAll("title").data(text ? [text] : []).join("title").text(t => t);
    }
}
