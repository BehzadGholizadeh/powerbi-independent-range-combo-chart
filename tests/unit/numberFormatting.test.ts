import { describe, expect, it } from "vitest";
import { transform, TransformDeps } from "../../src/data/dataTransform";
import {
    axisTickFormatter, createFormatter, hasEmbeddedScale, isPercentFormat, resolveDisplayUnit, resolveFormatString,
    seriesLabelFormatter, seriesTooltipFormatter,
} from "../../src/utils/format";
import { defaultSeriesSettings } from "../../src/settings";
import { SeriesModel } from "../../src/data/types";
import { buildDataView, buildDualLegendDataView, FakeSelectionId, MONTHS } from "../fixtures/fakes";

const deps: TransformDeps = {
    createCategoryId: (c, i) => new FakeSelectionId(`${c?.source.roles?.["columnLegend"] ? "col" : "cat"}:${i}`) as never,
    defaultColor: k => `#${k.slice(0, 6)}`,
    formatCategory: v => (v === null || v === undefined ? "(Blank)" : String(v)),
    createSeriesId: (_v, g) => new FakeSelectionId(`series:${String(g.name)}`) as never,
};

function makeSeries(overrides: Partial<SeriesModel> = {}): SeriesModel {
    return {
        key: "column|S",
        queryName: "S",
        name: "S",
        kind: "column",
        kindIndex: 0,
        values: [1250, 125000, 25000000],
        highlights: null,
        formatString: "#,##0",
        pointFormatStrings: null,
        settings: defaultSeriesSettings("column", "#118DFF"),
        legendMember: null,
        selector: { metadata: "S" },
        settingsKey: "q:S",
        ...overrides,
    };
}

describe("number format types", () => {
    it("formats integer, decimal, percentage, currency, negative, zero, blank, very large and very small values", () => {
        expect(createFormatter("#,##0", 1, null, 0, "en-US")(125000)).toBe("125,000");
        expect(createFormatter("#,##0.00", 1, null, 0, "en-US")(125000.25)).toBe("125,000.25");
        expect(createFormatter("0.00%", 1, null, 0, "en-US")(0.1875)).toBe("18.75%");
        expect(createFormatter("$#,##0", 1, null, 0, "en-US")(125000)).toBe("$125,000");
        expect(createFormatter("#,##0;(#,##0);-", 1, null, 0, "en-US")(-125000)).toBe("(125,000)");
        expect(createFormatter("#,##0", 1, null, 0, "en-US")(0)).toBe("0");
        expect(createFormatter("#,##0", 1, null, 0, "en-US")(null)).toBe("(Blank)");
        expect(createFormatter("#,##0", 1, null, 0, "en-US")(Number.NaN)).toBe("(Blank)");
        expect(createFormatter("#,##0", 1, 2, 1e12, "en-US")(1.5e12)).toBe("1,500,000,000,000.00");
        expect(createFormatter("0.00000", 1, null, 0, "en-US")(0.00012)).toBe("0.00012");
    });

    it("respects locale separators (de-DE vs en-US)", () => {
        const en = createFormatter("#,##0.00", 1, null, 0, "en-US")(1234.56);
        const de = createFormatter("#,##0.00", 1, null, 0, "de-DE")(1234.56);
        expect(en).toBe("1,234.56");
        expect(de).toBe("1.234,56");
    });
});

describe("display units and decimal precision", () => {
    it("None (1) never appends K/M/B/T; Thousands (1e3), Millions (1e6), Billions (1e9) scale presentation only", () => {
        expect(createFormatter("#,##0", 1, null, 25e6, "en-US")(25000000)).toBe("25,000,000");
        expect(createFormatter("#,##0.##", 1e3, 2, 1250, "en-US")(1250)).toBe("1.25K");
        expect(createFormatter("#,##0.##", 1e6, 2, 125000, "en-US")(125000)).toBe("0.13M");
        expect(createFormatter("#,##0.##", 1e6, 0, 25e6, "en-US")(25000000)).toBe("25M");
        expect(createFormatter("#,##0.##", 1e9, 1, 2.5e9, "en-US")(2.5e9)).toBe("2.5bn");
    });

    it("Auto (0) picks unit from magnitude and Custom (-1) divides by customDisplayUnit without mutating data", () => {
        expect(resolveDisplayUnit(0, 1000, 50000)).toBe(1000);
        expect(resolveDisplayUnit(0, 1000, 5e6)).toBe(1e6);
        expect(resolveDisplayUnit(-1, 500, 50000)).toBe(500);
        const raw = [1000, 2500];
        const f = createFormatter("#,##0.##", -1, 1, 2500, "en-US", 500);
        expect(f(raw[0])).toBe("2.0");
        expect(f(raw[1])).toBe("5.0");
        expect(raw).toEqual([1000, 2500]);
    });

    it("prevents double scaling for percentages", () => {
        expect(isPercentFormat("0.00%")).toBe(true);
        expect(hasEmbeddedScale('#,##0,"K"')).toBe(true);
        expect(createFormatter("0.00%", 0, null, 1e6, "en-US")(0.1875)).toBe("18.75%");
    });
});

describe("formatting precedence", () => {
    it("element custom > series custom > dynamic point format > measure format > auto", () => {
        expect(resolveFormatString("#,##0", "inherit", "", "custom", "$#,##0.00", "0.0%")).toBe("$#,##0.00");
        expect(resolveFormatString("#,##0", "custom", "0.00", "inherit", "", "0.0%")).toBe("0.00");
        expect(resolveFormatString("#,##0", "inherit", "", "inherit", "", "0.0%")).toBe("0.0%");
        expect(resolveFormatString("#,##0", "inherit", "", "inherit", "", undefined)).toBe("#,##0");
        expect(resolveFormatString("#,##0", "auto", "", "inherit", "", undefined)).toBeUndefined();
        expect(resolveFormatString("#,##0", "custom", "0.00", "auto", "", undefined)).toBeUndefined();
    });

    it("axisTickFormatter honours axis-level overrides when set, otherwise inherits series", () => {
        const s = makeSeries({ formatString: "$#,##0" });
        const inherited = axisTickFormatter(s, [0, 2e6], 5e5, "en-US");
        expect(inherited(1e6)).toBe("$1.0M");
        const overridden = axisTickFormatter(s, [0, 2e6], 5e5, "en-US", {
            formatMode: "custom", customFormat: "#,##0", displayUnits: 1, customDisplayUnit: 1000, decimals: 0,
        });
        expect(overridden(1e6)).toBe("1,000,000");
    });
});

describe("dynamic format strings in DataView", () => {
    it("preserves per-member dynamic format strings for both Column Legend and Line Legend simultaneously", () => {
        const dv = buildDualLegendDataView(
            MONTHS.slice(0, 3),
            ["Sales", "Quantity"],
            ["Margin", "Basket"],
            [
                {
                    name: "Dynamic Column",
                    role: "columnValues",
                    byMember: { Sales: [125000000, 130000000, 140000000], Quantity: [12500, 13000, 14000] },
                    formatByMember: { Sales: "$#,##0", Quantity: "#,##0" },
                },
                {
                    name: "Dynamic Line",
                    role: "lineValues",
                    byMember: { Margin: [0.1875, 0.2, 0.215], Basket: [1250000.5, 1300000.25, 1350000.75] },
                    formatByMember: { Margin: "0.00%", Basket: "$#,##0.00" },
                },
            ],
        );
        const model = transform(dv, deps);
        const byName = new Map(model.series.map(s => [s.name, s]));
        expect(seriesTooltipFormatter(byName.get("Sales")!, undefined, "en-US")(125000000)).toBe("$125,000,000");
        expect(seriesTooltipFormatter(byName.get("Quantity")!, undefined, "en-US")(12500)).toBe("12,500");
        expect(seriesTooltipFormatter(byName.get("Margin")!, undefined, "en-US")(0.1875)).toBe("18.75%");
        expect(seriesTooltipFormatter(byName.get("Basket")!, undefined, "en-US")(1250000.5)).toBe("$1,250,000.50");
    });

    it("supports per-point dynamic format strings changing with filter context within one series", () => {
        const dv = buildDataView(["US", "EU", "Rate"], [
            {
                name: "Mixed",
                role: "lineValues",
                values: [1200, 1500, 0.25],
                pointFormats: ["$#,##0", "€#,##0.00", "0.0%"],
            },
        ]);
        const model = transform(dv, deps);
        const s = model.series[0];
        const f = seriesLabelFormatter(s, { formatMode: "inherit", customFormat: "", displayUnits: 1, customDisplayUnit: 1000, decimals: null }, "en-US");
        expect(f(1200, 0)).toBe("$1,200");
        expect(f(1500, 1)).toBe("€1,500.00");
        expect(f(0.25, 2)).toBe("25.0%");
    });
});
