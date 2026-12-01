"use strict";

import powerbi from "powerbi-visuals-api";
import "../style/visual.less";
import { valueFormatter } from "powerbi-visuals-utils-formattingutils";

import { ChartModel, SeriesKind, SeriesModel } from "./data/types";
import { emptyModel, transform } from "./data/dataTransform";
import { gridReference, planAxes, resolveScales, ResolvedScale } from "./scales/scaleResolver";
import {
    computeLayout, LEGEND_COL_ALL, LEGEND_COL_NONE, LEGEND_LINE_ALL, LEGEND_LINE_NONE, LegendItem, LegendPanelInput,
} from "./rendering/layout";
import { Renderer } from "./rendering/renderer";
import { NumberFormatter, seriesLabelFormatter, seriesTooltipFormatter } from "./utils/format";
import { buildTooltip } from "./interactions/tooltip";
import { buildFormattingModel } from "./formatting/formattingModel";
import { DEFAULT_TEXT_COLOR } from "./settings";

import IVisual = powerbi.extensibility.visual.IVisual;
import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import ISelectionManager = powerbi.extensibility.ISelectionManager;
import ISelectionId = powerbi.visuals.ISelectionId;

export class Visual implements IVisual {
    private host: IVisualHost;
    private root: HTMLElement;
    private chartEl: HTMLElement;
    private messageEl: HTMLElement;
    private renderer: Renderer;
    private selectionManager: ISelectionManager;

    private model: ChartModel = emptyModel();
    private visible: SeriesModel[] = [];
    private scales = new Map<string, ResolvedScale>();
    private formatters = new Map<string, NumberFormatter>();
    private tooltipFormatters = new Map<string, NumberFormatter>();
    private columnLegendHidden = new Set<string>();
    private lineLegendHidden = new Set<string>();
    private selected = new Set<number>();
    private viewport: powerbi.IViewport = { width: 0, height: 0 };

    /** false e.g. on dashboard tiles: no selection / legend toggling there. */
    private get allowInteractions(): boolean {
        return this.host.hostCapabilities?.allowInteractions !== false;
    }

    constructor(options: VisualConstructorOptions) {
        this.host = options.host;
        this.root = options.element;
        this.root.classList.add("msc-visual");
        this.chartEl = document.createElement("div");
        this.chartEl.className = "msc-chart";
        this.messageEl = document.createElement("div");
        this.messageEl.className = "msc-message";
        this.root.appendChild(this.chartEl);
        this.root.appendChild(this.messageEl);

        this.selectionManager = this.host.createSelectionManager();
        this.selectionManager.registerOnSelectCallback((ids: ISelectionId[]) => {
            this.syncSelection(ids);
            this.draw();
        });

        this.renderer = new Renderer(this.chartEl, {
            onLegendClick: (key, kind) => { if (this.allowInteractions) this.toggleLegend(key, kind); },
            onCategoryClick: (i, multi) => this.selectCategory(i, multi),
            onBackgroundClick: () => {
                if (!this.allowInteractions) return;
                this.selectionManager.clear().then(() => {
                    this.selected.clear();
                    this.draw();
                });
            },
            onHover: (i, e) => this.showTooltip(i, e),
            onLeave: () => this.host.tooltipService.hide({ immediately: true, isTouchEvent: false }),
            onContextMenu: (i, e) => {
                if (!this.allowInteractions) return;
                const id = i >= 0 ? this.model.category.identities[i] : ({} as ISelectionId);
                this.selectionManager.showContextMenu(id, { x: e.clientX, y: e.clientY });
            },
        });
    }

    public update(options: VisualUpdateOptions): void {
        this.host.eventService?.renderingStarted(options);
        try {
            this.viewport = options.viewport;
            const dataView = options.dataViews?.[0];
            this.model = transform(dataView, {
                createCategoryId: (cats, i) => {
                    let b = this.host.createSelectionIdBuilder();
                    const list = !cats ? [] : Array.isArray(cats) ? cats : [cats];
                    for (const c of list) b = b.withCategory(c, i);
                    return b.createSelectionId();
                },
                defaultColor: colorKey => this.host.colorPalette.getColor(colorKey).value,
                createSeriesId: (values, group) => this.host.createSelectionIdBuilder().withSeries(values, group).createSelectionId(),
                formatCategory: (v, col) => {
                    if (v === null || v === undefined || v === "") return "(Blank)";
                    return valueFormatter.format(v, col?.format, false, this.host.locale);
                },
            });
            this.applyHighContrast();
            const colKeys = new Set(this.model.series.filter(s => s.kind === "column").map(s => s.key));
            const lineKeys = new Set(this.model.series.filter(s => s.kind === "line").map(s => s.key));
            for (const k of [...this.columnLegendHidden]) if (!colKeys.has(k)) this.columnLegendHidden.delete(k);
            for (const k of [...this.lineLegendHidden]) if (!lineKeys.has(k)) this.lineLegendHidden.delete(k);
            this.syncSelection(this.selectionManager.getSelectionIds() as ISelectionId[]);
            this.draw();
            this.host.eventService?.renderingFinished(options);
        } catch (e) {
            this.host.eventService?.renderingFailed(options, String(e));
            throw e;
        }
    }

    public getFormattingModel(): powerbi.visuals.FormattingModel {
        // Scales of all series with "Show" on, so empty manual boxes can be pre-filled with the drawn bound.
        const all = resolveScales(this.model.series.filter(s => s.settings.show), 5, this.model.settings.scaleGrouping);
        return buildFormattingModel(this.model, all);
    }

    // ------------------------------------------------------------------ internals

    private applyHighContrast(): void {
        const p = this.host.colorPalette;
        if (!p.isHighContrast) return;
        const fg = p.foreground.value;
        const g = this.model.settings;
        g.legend.color = fg;
        g.categoryAxis.color = fg;
        g.categoryAxis.titleColor = fg;
        g.categoryAxis.lineColor = fg;
        g.dataLabels.color = fg;
        g.columnDataLabels.color = fg;
        g.lineDataLabels.color = fg;
        g.gridlines.color = fg;
        for (const a of [g.columnAxis, g.lineAxis]) {
            a.useSeriesColor = false;
            a.color = fg;
            a.lineColor = fg;
        }
        for (const s of this.model.series) s.settings.color = fg;
    }

    private syncSelection(ids: ISelectionId[]): void {
        this.selected.clear();
        if (!ids?.length) return;
        this.model.category.identities.forEach((id, i) => {
            if (ids.some(s => s.equals(id))) this.selected.add(i);
        });
    }

    /**
     * Local series visibility, completely independent between Column Legend and Line Legend.
     * Never touches the selection manager, so report filters and other visuals are not affected.
     */
    private toggleLegend(key: string, kind: SeriesKind): void {
        const hidden = kind === "column" ? this.columnLegendHidden : this.lineLegendHidden;
        const allKey = kind === "column" ? LEGEND_COL_ALL : LEGEND_LINE_ALL;
        const noneKey = kind === "column" ? LEGEND_COL_NONE : LEGEND_LINE_NONE;
        if (key === allKey) hidden.clear();
        else if (key === noneKey) {
            for (const s of this.model.series) if (s.kind === kind) hidden.add(s.key);
        } else if (hidden.has(key)) hidden.delete(key);
        else hidden.add(key);
        this.draw();
    }

    private selectCategory(i: number, multi: boolean): void {
        if (!this.allowInteractions) return;
        const id = this.model.category.identities[i];
        if (!id) return;
        this.selectionManager.select(id, multi).then(ids => {
            this.syncSelection(ids as ISelectionId[]);
            this.draw();
        });
    }

    private showTooltip(i: number, e: MouseEvent): void {
        if (!this.model.settings.tooltips.show) return;
        const rect = this.root.getBoundingClientRect();
        this.host.tooltipService.show({
            coordinates: [e.clientX - rect.left, e.clientY - rect.top],
            isTouchEvent: false,
            dataItems: buildTooltip({ model: this.model, visibleSeries: this.visible, scales: this.scales, locale: this.host.locale }, i, this.tooltipFormatters),
            identities: [this.model.category.identities[i]],
        });
    }

    private draw(): void {
        const model = this.model;
        const { width, height } = this.viewport;
        const hasData = model.series.length > 0 && model.category.labels.length > 0;
        if (!hasData) {
            this.renderer.clear();
            this.messageEl.style.display = "flex";
            this.messageEl.textContent = model.series.length === 0
                ? "Add a field to X-axis and one or more measures to Column values and/or Line values."
                : "No data to display.";
            return;
        }
        this.messageEl.style.display = "none";

        const shown = model.series.filter(s => s.settings.show);
        const hiddenFor = (kind: SeriesKind) => (kind === "column" ? this.columnLegendHidden : this.lineLegendHidden);
        this.visible = shown.filter(s => !hiddenFor(s.kind).has(s.key));
        this.scales = resolveScales(this.visible, 5, model.settings.scaleGrouping);
        this.formatters = new Map(this.visible.map(s => [
            s.key,
            seriesLabelFormatter(s, s.kind === "column" ? model.settings.columnDataLabels : model.settings.lineDataLabels, this.host.locale),
        ]));
        this.tooltipFormatters = new Map(this.visible.map(s => [
            s.key,
            seriesTooltipFormatter(s, model.settings.tooltips, this.host.locale),
        ]));

        const buildPanel = (kind: SeriesKind, title: string, showPanel: boolean): LegendPanelInput => {
            if (!showPanel) return { kind, title, items: [] };
            const family = shown.filter(s => s.kind === kind);
            if (!family.length) return { kind, title, items: [] };
            const hidden = hiddenFor(kind);
            const items: LegendItem[] = family.map(s => ({
                key: s.key, name: s.name, kind: s.kind, color: s.settings.color, hidden: hidden.has(s.key),
            }));
            if (model.settings.legend.showControls && family.length > 1 && this.allowInteractions) {
                items.unshift(
                    { key: kind === "column" ? LEGEND_COL_ALL : LEGEND_LINE_ALL, name: "All", kind: "control", color: "", hidden: false },
                    { key: kind === "column" ? LEGEND_COL_NONE : LEGEND_LINE_NONE, name: "None", kind: "control", color: "", hidden: false },
                );
            }
            return { kind, title, items };
        };

        const colTitle = model.columnLegendName ? `${model.columnLegendName}:` : "Columns:";
        const lineTitle = model.lineLegendName ? `${model.lineLegendName}:` : "Lines:";
        const legendPanels: LegendPanelInput[] = [
            buildPanel("column", colTitle, model.settings.legend.showColumnLegend),
            buildPanel("line", lineTitle, model.settings.legend.showLineLegend),
        ];

        const warnings: string[] = [];
        if (model.settings.general.showWarnings) {
            for (const s of this.visible) {
                for (const w of this.scales.get(s.key)?.range.warnings ?? []) warnings.push(`${s.name}: ${w}`);
            }
        }
        const axes = planAxes(this.visible, this.scales, model.settings.scaleGrouping);
        const layoutInput = {
            width, height,
            settings: model.settings,
            legendPanels,
            categoryLabels: model.category.labels,
            categoryName: model.category.displayName,
            gridReference: gridReference(this.visible, this.scales, model.settings.gridlines.reference),
            axes,
            seriesByKey: new Map(this.visible.map(s => [s.key, s] as [string, SeriesModel])),
            hasWarnings: warnings.length > 0,
            locale: this.host.locale,
        };
        let layout = computeLayout(layoutInput);
        if (layout.droppedAxes > 0 && model.settings.general.showWarnings) {
            warnings.push(`${layout.droppedAxes} value axis/axes hidden – not enough space (values still in tooltips)`);
            if (!layoutInput.hasWarnings) layout = computeLayout({ ...layoutInput, hasWarnings: true });
        }

        this.renderer.render({
            model,
            visible: this.visible,
            scales: this.scales,
            layout,
            selected: this.selected,
            warnings,
            formatters: this.formatters,
            textColor: model.settings.categoryAxis.color || DEFAULT_TEXT_COLOR,
        });
    }
}
