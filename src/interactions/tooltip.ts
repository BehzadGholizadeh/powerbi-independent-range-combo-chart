import powerbi from "powerbi-visuals-api";
import { ChartModel, SeriesModel } from "../data/types";
import { ResolvedScale } from "../scales/scaleResolver";
import { createFormatter, NumberFormatter, seriesTooltipFormatter } from "../utils/format";

export interface TooltipContext {
    model: ChartModel;
    visibleSeries: SeriesModel[];
    scales: Map<string, ResolvedScale>;
    locale?: string;
}

/**
 * `formatters` (optional) caches tooltip formatters per series key.
 *
 * Shared (per-category) tooltip: the real, unscaled values of every visible series, plus a note when the
 * value lies outside the series' display range, plus extra tooltip-well measures.
 */
export function buildTooltip(ctx: TooltipContext, index: number, formatters?: Map<string, NumberFormatter>): powerbi.extensibility.VisualTooltipDataItem[] {
    const { model, visibleSeries, scales } = ctx;
    if (index < 0 || index >= model.category.labels.length) return [];
    const header = model.category.labels[index];
    const items: powerbi.extensibility.VisualTooltipDataItem[] = [];

    for (const s of visibleSeries) {
        const f = formatters?.get(s.key) ?? seriesTooltipFormatter(s, model.settings.tooltips, ctx.locale);
        const v = s.values[index];
        let value = f(v, index);
        const sc = scales.get(s.key);
        if (v !== null && sc) {
            if (v > sc.domain[1]) value += "  ▲ above display range";
            else if (v < sc.domain[0]) value += "  ▼ below display range";
        }
        items.push({
            displayName: s.name,
            value,
            color: s.settings.color,
            header,
        });
        const h = s.highlights?.[index];
        if (s.highlights && h !== null && h !== undefined) {
            items.push({ displayName: `${s.name} (highlighted)`, value: f(h, index), color: s.settings.color, header });
        }
    }
    for (const t of model.tooltipExtras) {
        const f = createFormatter(t.formatString, 1, null, 0, ctx.locale);
        items.push({ displayName: t.name, value: f(t.values[index]), header });
    }
    return items;
}
