/**
 * Format pane model. Per-series settings use FormattingContainer: Power BI renders ONE card with a
 * "Series" drop-down, so the pane stays compact no matter how many measures are bound.
 * Values are persisted on each measure's metadata column via selector { metadata: queryName }.
 *
 * Control names are written as string literals (e.g. "ToggleSwitch"): the typings accept them and they
 * avoid depending on `const enum`s at runtime.
 */
import powerbi from "powerbi-visuals-api";
import { ChartModel, DataLabelSettings, RangeConfig, SeriesModel, ValueAxisSettings } from "../data/types";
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

const SERIES_PROPS_APPEARANCE = [
    "show", "color", "transparency", "lineWidth", "lineStyle", "showMarkers", "markerSize", "blanks",
    "showLabels", "labelPosition", "labelFontSize", "labelColor", "formatMode", "customFormat", "displayUnits", "customDisplayUnit", "decimals",
];
const SERIES_PROPS_RANGE = ["rangeMode", "rangeMin", "rangeMax", "includeZero", "padding", "niceBounds", "outOfRange", "scaleGroup", "showAxis", "axisPosition", "axisTitle"];

function seriesSelector(s: SeriesModel): powerbi.data.Selector {
    return s.selector;
}

function itemName(s: SeriesModel): string {
    return `${s.name} (${s.kind === "column" ? "Column" : "Line"})`;
}

/**
 * Series that own a distinct settings object: the same measure in two wells shares its metadata object, and the
 * column and line series of one legend member share that member's object.
 */
function distinctSeries(model: ChartModel): SeriesModel[] {
    const seen = new Set<string>();
    return model.series.filter(s => (seen.has(s.settingsKey) ? false : (seen.add(s.settingsKey), true)));
}

function appearanceSlices(s: SeriesModel, i: number, defaultLabelShow: boolean, defaultLabelColor: string): Slice[] {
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
        toggle(u("showLabels"), "Data labels", d("series", "showLabels", sel), st.showLabels ?? defaultLabelShow),
        dropdown(u("labelPosition"), "Label position", d("series", "labelPosition", sel), st.labelPosition),
        num(u("labelFontSize"), "Label text size (0 = inherit)", d("series", "labelFontSize", sel), st.labelFontSize, { min: 0, max: 40, unit: "pt" }),
        color(u("labelColor"), "Label color", d("series", "labelColor", sel), st.labelColor || defaultLabelColor),
        dropdown(u("formatMode"), "Number format mode", d("series", "formatMode", sel), st.formatMode),
        dropdown(u("displayUnits"), "Display units", d("series", "displayUnits", sel), String(st.displayUnits)),
        num(u("decimals"), "Decimal places", d("series", "decimals", sel), st.decimals, { min: 0, max: 6, placeholder: "Auto" }),
    );
    if (st.formatMode === "custom") {
        slices.push(text(u("customFormat"), "Custom format string", d("series", "customFormat", sel), st.customFormat, "#,##0.00"));
    }
    if (st.displayUnits === -1) {
        slices.push(num(u("customDisplayUnit"), "Custom unit divisor", d("series", "customDisplayUnit", sel), st.customDisplayUnit, { min: 1 }));
    }
    return slices;
}

function rangeSlices(s: SeriesModel, i: number, scale: ResolvedScale | undefined, rangeLocked = false): Slice[] {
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

    const lock = (sl: Slice): Slice => (rangeLocked ? { ...sl, disabled: true } : sl);
    const slices: Slice[] = [lock(dropdown(u("rangeMode"), "Range mode", d("series", "rangeMode", sel), r.mode))];
    if (usesManualMin) slices.push(lock(num(u("rangeMin"), "Minimum", d("series", "rangeMin", sel), shownMin)));
    if (usesManualMax) slices.push(lock(num(u("rangeMax"), "Maximum", d("series", "rangeMax", sel), shownMax)));
    if (hasAutoSide) {
        slices.push(
            lock(toggle(u("includeZero"), "Include zero", d("series", "includeZero", sel), r.includeZero)),
            lock(num(u("padding"), "Auto padding", d("series", "padding", sel), r.paddingPercent, { min: 0, max: 100, unit: "%" })),
            lock(toggle(u("niceBounds"), "Round to nice values", d("series", "niceBounds", sel), r.nice)),
        );
    }
    slices.push(
        dropdown(u("outOfRange"), "Values outside range", d("series", "outOfRange", sel), st.outOfRange),
        lock(num(u("scaleGroup"), "Share scale with group (0 = own scale)", d("series", "scaleGroup", sel), st.scaleGroup, { min: 0, max: 99 })),
        toggle(u("showAxis"), "Show value axis", d("series", "showAxis", sel), st.showAxis),
        dropdown(u("axisPosition"), "Axis position", d("series", "axisPosition", sel), st.axisPosition),
        text(u("axisTitle"), "Axis title", d("series", "axisTitle", sel), st.axisTitle, s.name),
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

function text(uid: string, displayName: string, descriptor: Descriptor, value: string, placeholder: string): Slice {
    return { uid, displayName, control: { type: "TextInput", properties: { descriptor, value, placeholder } } };
}

type GroupSpec = [string, Slice[]];

function descriptorOf(s: Slice): Descriptor {
    return (s.control.properties as { descriptor: Descriptor }).descriptor;
}

/** Card with named groups (rendered as sections) and an optional On/Off switch bound to `<object>.show`. */
function groupedCard(uid: string, displayName: string, objectName: string, groups: GroupSpec[], show?: boolean): Card {
    const revert: Descriptor[] = [];
    const card: Card = {
        uid,
        displayName,
        groups: groups.map(([name, slices], i) => {
            revert.push(...slices.map(descriptorOf));
            return { uid: `${uid}_g${i}`, displayName: name, slices };
        }),
        revertToDefaultDescriptors: revert,
    };
    if (show !== undefined) {
        const desc = d(objectName, "show");
        card.topLevelToggle = { uid: `${uid}_show`, suppressDisplayName: true, control: { type: "ToggleSwitch", properties: { descriptor: desc, value: show } } };
        revert.push(desc);
    }
    return card;
}

function valueAxisCard(uid: string, displayName: string, o: string, a: ValueAxisSettings): Card {
    const values: Slice[] = [
        toggle(`${uid}_showLabels`, "Labels", d(o, "showLabels"), a.showLabels),
        num(`${uid}_fontSize`, "Text size", d(o, "fontSize"), a.fontSize, { min: 6, max: 40, unit: "pt" }),
        toggle(`${uid}_useSeriesColor`, "Use series colors", d(o, "useSeriesColor"), a.useSeriesColor),
    ];
    if (!a.useSeriesColor) values.push(color(`${uid}_color`, "Text color", d(o, "color"), a.color));
    values.push(dropdown(`${uid}_density`, "Label density", d(o, "density"), a.density));
    const line: Slice[] = [toggle(`${uid}_showLine`, "Axis line", d(o, "showLine"), a.showLine)];
    if (!a.useSeriesColor) line.push(color(`${uid}_lineColor`, "Line color", d(o, "lineColor"), a.lineColor));
    line.push(toggle(`${uid}_showTicks`, "Tick marks", d(o, "showTicks"), a.showTicks));
    const numbers: Slice[] = [
        dropdown(`${uid}_formatMode`, "Format mode", d(o, "formatMode"), a.formatMode),
        dropdown(`${uid}_displayUnits`, "Display units", d(o, "displayUnits"), String(a.displayUnits)),
        num(`${uid}_decimals`, "Decimal places", d(o, "decimals"), a.decimals, { min: 0, max: 6, placeholder: "Auto" }),
    ];
    if (a.formatMode === "custom") {
        numbers.push(text(`${uid}_customFormat`, "Custom format string", d(o, "customFormat"), a.customFormat, "#,##0.00"));
    }
    if (a.displayUnits === -1) {
        numbers.push(num(`${uid}_customDisplayUnit`, "Custom unit divisor", d(o, "customDisplayUnit"), a.customDisplayUnit, { min: 1 }));
    }
    const card = groupedCard(uid, displayName, o, [
        ["Values", values],
        ["Numbers", numbers],
        ["Title", [
            toggle(`${uid}_showTitle`, "Title", d(o, "showTitle"), a.showTitle),
            num(`${uid}_titleFontSize`, "Title text size", d(o, "titleFontSize"), a.titleFontSize, { min: 6, max: 40, unit: "pt" }),
        ]],
        ["Axis line and ticks", line],
    ], a.show);
    // colour descriptors are revertible even while hidden
    card.revertToDefaultDescriptors!.push(d(o, "color"), d(o, "lineColor"), d(o, "customFormat"), d(o, "customDisplayUnit"));
    return card;
}

function dataLabelsCard(uid: string, displayName: string, o: string, dl: DataLabelSettings): Card {
    const values: Slice[] = [
        dropdown(`${uid}_position`, "Position", d(o, "position"), dl.position),
        num(`${uid}_fontSize`, "Text size", d(o, "fontSize"), dl.fontSize, { min: 6, max: 40, unit: "pt" }),
        color(`${uid}_color`, "Color", d(o, "color"), dl.color),
        toggle(`${uid}_bold`, "Bold", d(o, "bold"), dl.bold),
        toggle(`${uid}_showBackground`, "Background", d(o, "showBackground"), dl.showBackground),
    ];
    if (dl.showBackground) {
        values.push(color(`${uid}_backgroundColor`, "Background color", d(o, "backgroundColor"), dl.backgroundColor));
    }
    const numbers: Slice[] = [
        dropdown(`${uid}_formatMode`, "Format mode", d(o, "formatMode"), dl.formatMode),
        dropdown(`${uid}_displayUnits`, "Display units", d(o, "displayUnits"), String(dl.displayUnits)),
        num(`${uid}_decimals`, "Decimal places", d(o, "decimals"), dl.decimals, { min: 0, max: 6, placeholder: "Auto" }),
    ];
    if (dl.formatMode === "custom") {
        numbers.push(text(`${uid}_customFormat`, "Custom format string", d(o, "customFormat"), dl.customFormat, "#,##0.00"));
    }
    if (dl.displayUnits === -1) {
        numbers.push(num(`${uid}_customDisplayUnit`, "Custom unit divisor", d(o, "customDisplayUnit"), dl.customDisplayUnit, { min: 1 }));
    }
    const card = groupedCard(uid, displayName, o, [
        ["Values", values],
        ["Numbers", numbers],
    ], dl.show);
    card.revertToDefaultDescriptors!.push(d(o, "backgroundColor"), d(o, "customFormat"), d(o, "customDisplayUnit"));
    return card;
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

function groupRangeSlices(prefix: string, r: RangeConfig, scale: ResolvedScale | undefined): Slice[] {
    const o = "scaleGrouping";
    const u = (p: string) => `sg_${prefix}_${p}`;
    const usesManualMin = r.mode === "manual" || r.mode === "manualMin";
    const usesManualMax = r.mode === "manual" || r.mode === "manualMax";
    const hasAutoSide = !(usesManualMin && usesManualMax);
    const shownMin = r.manualMin ?? scale?.range.min ?? null;
    const shownMax = r.manualMax ?? scale?.range.max ?? null;

    const slices: Slice[] = [dropdown(u("rangeMode"), "Range mode", d(o, `${prefix}RangeMode`), r.mode)];
    if (usesManualMin) slices.push(num(u("min"), "Minimum", d(o, `${prefix}Min`), shownMin));
    if (usesManualMax) slices.push(num(u("max"), "Maximum", d(o, `${prefix}Max`), shownMax));
    if (hasAutoSide) {
        slices.push(
            toggle(u("includeZero"), "Include zero", d(o, `${prefix}IncludeZero`), r.includeZero),
            num(u("padding"), "Auto padding", d(o, `${prefix}Padding`), r.paddingPercent, { min: 0, max: 100, unit: "%" }),
            toggle(u("niceBounds"), "Round to nice values", d(o, `${prefix}NiceBounds`), r.nice),
        );
    }
    return slices;
}

function scaleGroupingCard(model: ChartModel, scales: Map<string, ResolvedScale>): Card {
    const sg = model.settings.scaleGrouping;
    const o = "scaleGrouping";
    const groups: GroupSpec[] = [
        ["Mode", [dropdown("sg_mode", "Scale grouping mode", d(o, "mode"), sg.mode)]],
    ];
    if (sg.mode === "sharedByType") {
        const colRep = model.series.find(s => s.kind === "column" && s.settings.show);
        const lineRep = model.series.find(s => s.kind === "line" && s.settings.show);
        groups.push(["Column group range", groupRangeSlices("column", sg.column, colRep ? scales.get(colRep.key) : undefined)]);
        groups.push(["Line group range", groupRangeSlices("line", sg.line, lineRep ? scales.get(lineRep.key) : undefined)]);
    } else if (sg.mode === "unified") {
        const anyRep = model.series.find(s => s.settings.show);
        groups.push(["Unified range", groupRangeSlices("unified", sg.unified, anyRep ? scales.get(anyRep.key) : undefined)]);
    }
    const card = groupedCard("scaleGroupingCard", "Scale grouping", o, groups);
    for (const prefix of ["column", "line", "unified"]) {
        card.revertToDefaultDescriptors!.push(
            d(o, `${prefix}RangeMode`), d(o, `${prefix}Min`), d(o, `${prefix}Max`),
            d(o, `${prefix}IncludeZero`), d(o, `${prefix}Padding`), d(o, `${prefix}NiceBounds`),
        );
    }
    return card;
}

export function buildFormattingModel(model: ChartModel, scales: Map<string, ResolvedScale>): FM {
    const g = model.settings;
    const x = g.categoryAxis;
    const series = distinctSeries(model);
    const cards: Card[] = [];
    const rangeLocked = g.scaleGrouping.mode !== "independent";

    if (series.length) {
        cards.push(seriesCard("seriesCard", "Series", series, SERIES_PROPS_APPEARANCE, (s, i) => {
            const dl = s.kind === "column" ? g.columnDataLabels : g.lineDataLabels;
            return appearanceSlices(s, i, dl.show, dl.color);
        }));
        cards.push(seriesCard("rangeCard", "Series ranges & axes", series, SERIES_PROPS_RANGE, (s, i) => rangeSlices(s, i, scales.get(s.key), rangeLocked)));
    }
    cards.push(scaleGroupingCard(model, scales));

    cards.push(simpleCard("legendCard", "Legend", "legend", [
        toggle("legend_showColumnLegend", "Show column legend", d("legend", "showColumnLegend"), g.legend.showColumnLegend),
        toggle("legend_showLineLegend", "Show line legend", d("legend", "showLineLegend"), g.legend.showLineLegend),
        dropdown("legend_position", "Position", d("legend", "position"), g.legend.position),
        num("legend_fontSize", "Text size", d("legend", "fontSize"), g.legend.fontSize, { min: 6, max: 40, unit: "pt" }),
        color("legend_color", "Text color", d("legend", "color"), g.legend.color),
        toggle("legend_showControls", "Show All / None buttons", d("legend", "showControls"), g.legend.showControls),
    ], { value: g.legend.show }));

    const showAllAxes = g.axesVisibility.showAllAxes;
    const allAxesDesc = d("axesVisibility", "showAllAxes");
    cards.push({
        uid: "axesVisibilityCard",
        displayName: "Global axis visibility",
        topLevelToggle: {
            uid: "axes_showAllAxes",
            suppressDisplayName: true,
            control: { type: "ToggleSwitch", properties: { descriptor: allAxesDesc, value: showAllAxes } },
        },
        groups: [],
        revertToDefaultDescriptors: [allAxesDesc],
    });

    const xCard = groupedCard("xCard", "X-axis", "categoryAxis", [
        ["Values", [
            toggle("x_showLabels", "Labels", d("categoryAxis", "showLabels"), x.showLabels),
            num("x_fontSize", "Text size", d("categoryAxis", "fontSize"), x.fontSize, { min: 6, max: 40, unit: "pt" }),
            color("x_color", "Text color", d("categoryAxis", "color"), x.color),
            dropdown("x_rotation", "Label rotation", d("categoryAxis", "rotation"), x.rotation),
            num("x_labelInterval", "Show every Nth label (0 = auto)", d("categoryAxis", "labelInterval"), x.labelInterval, { min: 0, max: 1000 }),
        ]],
        ["Title", [
            toggle("x_showTitle", "Title", d("categoryAxis", "showTitle"), x.showTitle),
            text("x_titleText", "Title text", d("categoryAxis", "titleText"), x.titleText, model.category.displayName || "Category field name"),
            num("x_titleFontSize", "Title text size", d("categoryAxis", "titleFontSize"), x.titleFontSize, { min: 6, max: 40, unit: "pt" }),
            color("x_titleColor", "Title color", d("categoryAxis", "titleColor"), x.titleColor),
        ]],
        ["Axis line and ticks", [
            toggle("x_showLine", "Axis line", d("categoryAxis", "showLine"), x.showLine),
            color("x_lineColor", "Line color", d("categoryAxis", "lineColor"), x.lineColor),
            toggle("x_showTicks", "Tick marks", d("categoryAxis", "showTicks"), x.showTicks),
        ]],
        ["Layout", [
            num("x_innerPadding", "Space between categories", d("categoryAxis", "innerPadding"), x.innerPadding, { min: 0, max: 90, unit: "%" }),
        ]],
    ], x.show);
    const colAxisCard = valueAxisCard("columnAxisCard", "Column axis (Y)", "columnAxis", g.columnAxis);
    const lineAxisCard = valueAxisCard("lineAxisCard", "Line axis (secondary Y)", "lineAxis", g.lineAxis);
    if (!showAllAxes) {
        const reason = "Global axis visibility is turned off";
        for (const c of [xCard, colAxisCard, lineAxisCard]) {
            c.disabled = true;
            c.disabledReason = reason;
        }
    }
    cards.push(xCard, colAxisCard, lineAxisCard);

    cards.push(groupedCard("gridCard", "Gridlines", "gridlines", [
        ["Gridlines", [
            dropdown("grid_reference", "Follow scale of first", d("gridlines", "reference"), g.gridlines.reference),
            color("grid_color", "Color", d("gridlines", "color"), g.gridlines.color),
            num("grid_thickness", "Thickness", d("gridlines", "thickness"), g.gridlines.thickness, { min: 0.5, max: 10, unit: "px" }),
            dropdown("grid_style", "Style", d("gridlines", "style"), g.gridlines.style),
        ]],
    ], g.gridlines.show));

    cards.push(dataLabelsCard("columnDataLabelsCard", "Column data labels", "columnDataLabels", g.columnDataLabels));
    cards.push(dataLabelsCard("lineDataLabelsCard", "Line data labels", "lineDataLabels", g.lineDataLabels));

    const tt = g.tooltips;
    const ttSlices: Slice[] = [
        dropdown("tt_formatMode", "Format mode", d("tooltips", "formatMode"), tt.formatMode),
        dropdown("tt_displayUnits", "Display units", d("tooltips", "displayUnits"), String(tt.displayUnits)),
        num("tt_decimals", "Decimal places", d("tooltips", "decimals"), tt.decimals, { min: 0, max: 6, placeholder: "Auto" }),
    ];
    if (tt.formatMode === "custom") {
        ttSlices.push(text("tt_customFormat", "Custom format string", d("tooltips", "customFormat"), tt.customFormat, "#,##0.00"));
    }
    if (tt.displayUnits === -1) {
        ttSlices.push(num("tt_customDisplayUnit", "Custom unit divisor", d("tooltips", "customDisplayUnit"), tt.customDisplayUnit, { min: 1 }));
    }
    const ttCard = simpleCard("tooltipsCard", "Tooltips", "tooltips", ttSlices, { value: tt.show });
    ttCard.revertToDefaultDescriptors!.push(d("tooltips", "customFormat"), d("tooltips", "customDisplayUnit"));
    cards.push(ttCard);

    cards.push(simpleCard("generalCard", "Range warnings", "general", [
        toggle("general_warnings", "Show range warnings in chart", d("general", "showWarnings"), g.general.showWarnings),
    ]));

    return { cards };
}
