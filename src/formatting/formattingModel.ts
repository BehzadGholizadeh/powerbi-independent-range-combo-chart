/**
 * Format pane model. Per-series settings use FormattingContainer: Power BI renders ONE card with a
 * "Series" drop-down, so the pane stays compact no matter how many measures are bound.
 * Values are persisted on each measure's metadata column via selector { metadata: queryName }.
 *
 * Control names are written as string literals (e.g. "ToggleSwitch"): the typings accept them and they
 * avoid depending on `const enum`s at runtime.
 */
import powerbi from "powerbi-visuals-api";
import { ChartModel, SeriesModel } from "../data/types";
import { ResolvedScale } from "../scales/scaleResolver";

type FM = powerbi.visuals.FormattingModel;
type Card = powerbi.visuals.FormattingCard;
type Slice = powerbi.visuals.FormattingSlice;
type Descriptor = powerbi.visuals.FormattingDescriptor;

// ValidatorType is a const enum (Min = 0, Max = 1).
const MIN = 0 as unknown as powerbi.visuals.ValidatorType.Min;
const MAX = 1 as unknown as powerbi.visuals.ValidatorType.Max;

function d(objectName: string, propertyName: string, selector?: powerbi.data.Selector): Descriptor {
    return selector ? { objectName, propertyName, selector } : { objectName, propertyName };
}

function toggle(uid: string, displayName: string, descriptor: Descriptor, value: boolean): Slice {
    return { uid, displayName, control: { type: "ToggleSwitch", properties: { descriptor, value } } };
}

function color(uid: string, displayName: string, descriptor: Descriptor, value: string): Slice {
    return { uid, displayName, control: { type: "ColorPicker", properties: { descriptor, value: { value } } } };
}

function num(uid: string, displayName: string, descriptor: Descriptor, value: number | null, opts?: { min?: number; max?: number; unit?: string; placeholder?: string }): Slice {
    const options: powerbi.visuals.NumUpDownFormat = {};
    if (opts?.min !== undefined) options.minValue = { type: MIN, value: opts.min };
    if (opts?.max !== undefined) options.maxValue = { type: MAX, value: opts.max };
    if (opts?.unit) options.unitSymbol = opts.unit;
    return {
        uid, displayName,
        control: {
            type: "NumUpDown",
            properties: {
                descriptor,
                value: value as number, // null/undefined renders as an empty box (= Auto)
                options,
                placeholderText: opts?.placeholder,
            },
        },
    };
}

function dropdown(uid: string, displayName: string, descriptor: Descriptor, value: string): Slice {
    return { uid, displayName, control: { type: "Dropdown", properties: { descriptor, value } } };
}

const SERIES_PROPS_APPEARANCE = ["show", "color", "transparency", "lineWidth", "lineStyle", "showMarkers", "markerSize", "blanks", "showLabels", "displayUnits", "decimals"];
const SERIES_PROPS_RANGE = ["rangeMode", "rangeMin", "rangeMax", "includeZero", "padding", "niceBounds", "outOfRange", "scaleGroup", "showAxis", "axisPosition"];

function seriesSelector(s: SeriesModel): powerbi.data.Selector {
    return { metadata: s.queryName };
}

function itemName(s: SeriesModel): string {
    return `${s.name} (${s.kind === "column" ? "Column" : "Line"})`;
}

/** Series that own a distinct metadata object (same measure in two wells shares one object). */
function distinctSeries(model: ChartModel): SeriesModel[] {
    const seen = new Set<string>();
    return model.series.filter(s => (seen.has(s.queryName) ? false : (seen.add(s.queryName), true)));
}

function appearanceSlices(s: SeriesModel, i: number): Slice[] {
    const sel = seriesSelector(s);
    const st = s.settings;
    const u = (p: string) => `series_${i}_${p}`;
    const slices: Slice[] = [
        toggle(u("show"), "Show", d("series", "show", sel), st.show),
        color(u("color"), s.kind === "column" ? "Fill color" : "Line color", d("series", "color", sel), st.color),
        num(u("transparency"), "Transparency", d("series", "transparency", sel), st.transparency, { min: 0, max: 100, unit: "%" }),
    ];
    if (s.kind === "line") {
        slices.push(
            num(u("lineWidth"), "Stroke width", d("series", "lineWidth", sel), st.lineWidth, { min: 0.5, max: 20, unit: "px" }),
            dropdown(u("lineStyle"), "Line style", d("series", "lineStyle", sel), st.lineStyle),
            toggle(u("showMarkers"), "Show markers", d("series", "showMarkers", sel), st.showMarkers),
            num(u("markerSize"), "Marker size", d("series", "markerSize", sel), st.markerSize, { min: 1, max: 30, unit: "px" }),
            dropdown(u("blanks"), "Blank values", d("series", "blanks", sel), st.blanks),
        );
    }
    slices.push(
        toggle(u("showLabels"), "Data labels", d("series", "showLabels", sel), st.showLabels),
        dropdown(u("displayUnits"), "Display units", d("series", "displayUnits", sel), String(st.displayUnits)),
        num(u("decimals"), "Decimal places", d("series", "decimals", sel), st.decimals, { min: 0, max: 9, placeholder: "Auto" }),
    );
    return slices;
}

function rangeSlices(s: SeriesModel, i: number, scale: ResolvedScale | undefined): Slice[] {
    const sel = seriesSelector(s);
    const st = s.settings;
    const r = st.range;
    const u = (p: string) => `range_${i}_${p}`;
    const usesManualMin = r.mode === "manual" || r.mode === "manualMin";
    const usesManualMax = r.mode === "manual" || r.mode === "manualMax";
    const hasAutoSide = !(usesManualMin && usesManualMax);
    // Pre-fill empty manual boxes with the bound currently drawn (not persisted until edited).
    const shownMin = r.manualMin ?? scale?.range.min ?? null;
    const shownMax = r.manualMax ?? scale?.range.max ?? null;

    const slices: Slice[] = [dropdown(u("rangeMode"), "Range mode", d("series", "rangeMode", sel), r.mode)];
    if (usesManualMin) slices.push(num(u("rangeMin"), "Minimum", d("series", "rangeMin", sel), shownMin));
    if (usesManualMax) slices.push(num(u("rangeMax"), "Maximum", d("series", "rangeMax", sel), shownMax));
    if (hasAutoSide) {
        slices.push(
            toggle(u("includeZero"), "Include zero", d("series", "includeZero", sel), r.includeZero),
            num(u("padding"), "Auto padding", d("series", "padding", sel), r.paddingPercent, { min: 0, max: 100, unit: "%" }),
            toggle(u("niceBounds"), "Round to nice values", d("series", "niceBounds", sel), r.nice),
        );
    }
    slices.push(
        dropdown(u("outOfRange"), "Values outside range", d("series", "outOfRange", sel), st.outOfRange),
        num(u("scaleGroup"), "Share scale with group (0 = own scale)", d("series", "scaleGroup", sel), st.scaleGroup, { min: 0, max: 99 }),
        toggle(u("showAxis"), "Show value axis", d("series", "showAxis", sel), st.showAxis),
        dropdown(u("axisPosition"), "Axis position", d("series", "axisPosition", sel), st.axisPosition),
    );
    return slices;
}

function seriesCard(uid: string, displayName: string, series: SeriesModel[], props: string[], build: (s: SeriesModel, i: number) => Slice[]): Card {
    const revert: Descriptor[] = [];
    for (const s of series) for (const p of props) revert.push(d("series", p, seriesSelector(s)));
    return {
        uid,
        displayName,
        groups: [{
            uid: `${uid}_group`,
            displayName,
            suppressDisplayName: true,
            container: {
                uid: `${uid}_container`,
                displayName: "Series",
                containerItems: series.map((s, i) => ({
                    uid: `${uid}_item_${i}`,
                    displayName: itemName(s),
                    slices: build(s, i),
                })),
            },
        }],
        revertToDefaultDescriptors: revert,
    };
}

function simpleCard(uid: string, displayName: string, objectName: string, slices: Slice[], topToggle?: { value: boolean }): Card {
    const revert = slices.map(s => (s.control.properties as { descriptor: Descriptor }).descriptor);
    const card: Card = {
        uid,
        displayName,
        groups: [{ uid: `${uid}_group`, displayName, suppressDisplayName: true, slices }],
        revertToDefaultDescriptors: revert,
    };
    if (topToggle) {
        const desc = d(objectName, "show");
        card.topLevelToggle = { uid: `${uid}_show`, suppressDisplayName: true, control: { type: "ToggleSwitch", properties: { descriptor: desc, value: topToggle.value } } };
        revert.push(desc);
    }
    return card;
}

export function buildFormattingModel(model: ChartModel, scales: Map<string, ResolvedScale>): FM {
    const g = model.settings;
    const series = distinctSeries(model);
    const cards: Card[] = [];

    if (series.length) {
        cards.push(seriesCard("seriesCard", "Series", series, SERIES_PROPS_APPEARANCE, appearanceSlices));
        cards.push(seriesCard("rangeCard", "Series ranges & axes", series, SERIES_PROPS_RANGE, (s, i) => rangeSlices(s, i, scales.get(s.key))));
    }

    cards.push(simpleCard("legendCard", "Legend", "legend", [
        dropdown("legend_position", "Position", d("legend", "position"), g.legend.position),
        num("legend_fontSize", "Text size", d("legend", "fontSize"), g.legend.fontSize, { min: 6, max: 40, unit: "pt" }),
        color("legend_color", "Text color", d("legend", "color"), g.legend.color),
    ], { value: g.legend.show }));

    cards.push(simpleCard("xCard", "X-axis", "categoryAxis", [
        num("x_fontSize", "Text size", d("categoryAxis", "fontSize"), g.categoryAxis.fontSize, { min: 6, max: 40, unit: "pt" }),
        color("x_color", "Text color", d("categoryAxis", "color"), g.categoryAxis.color),
        num("x_innerPadding", "Space between categories", d("categoryAxis", "innerPadding"), g.categoryAxis.innerPadding, { min: 0, max: 90, unit: "%" }),
    ], { value: g.categoryAxis.show }));

    cards.push(simpleCard("yCard", "Value axes", "valueAxes", [
        num("y_fontSize", "Text size", d("valueAxes", "fontSize"), g.valueAxes.fontSize, { min: 6, max: 40, unit: "pt" }),
        toggle("y_titles", "Axis titles", d("valueAxes", "showTitles"), g.valueAxes.showTitles),
        toggle("y_grid", "Gridlines (first axis)", d("valueAxes", "gridlines"), g.valueAxes.gridlines),
        color("y_gridColor", "Gridline color", d("valueAxes", "gridlineColor"), g.valueAxes.gridlineColor),
    ], { value: g.valueAxes.show }));

    cards.push(simpleCard("labelsCard", "Data label text", "dataLabels", [
        num("labels_fontSize", "Text size", d("dataLabels", "fontSize"), g.dataLabels.fontSize, { min: 6, max: 40, unit: "pt" }),
        color("labels_color", "Text color", d("dataLabels", "color"), g.dataLabels.color),
    ]));

    cards.push(simpleCard("generalCard", "Range warnings", "general", [
        toggle("general_warnings", "Show range warnings in chart", d("general", "showWarnings"), g.general.showWarnings),
    ]));

    return { cards };
}
