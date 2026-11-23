import { describe, expect, it } from "vitest";
import powerbi from "powerbi-visuals-api";
import { transform, TransformDeps } from "../../src/data/dataTransform";
import { resolveScales } from "../../src/scales/scaleResolver";
import { buildDataView, buildGroupedDataView, FakeSelectionId, INDICATORS, MONTHS, pick, sampleMeasures, seriesObjects } from "../fixtures/fakes";

const deps: TransformDeps = {
    createCategoryId: (_c, i) => new FakeSelectionId(`cat:${i}`) as never,
    defaultColor: key => `color-of-${key}`,
    formatCategory: v => (v === null || v === undefined ? "(Blank)" : String(v)),
    createSeriesId: (_v, g) => new FakeSelectionId(`series:${String(g.name)}`) as never,
};

const DYN = "Measures.DynamicMetric";
const keyOf = (kind: "column" | "line", member: string, q = DYN) => `${kind}|${q}|m:${member}`;
const lineDyn = (members: string[], extra: Partial<Parameters<typeof buildGroupedDataView>[3]> = {}) =>
    transform(buildGroupedDataView(MONTHS, members, [{ name: "Dynamic Metric", role: "lineValues", byMember: pick(members) }], extra), deps);

describe("dynamic series from one measure + Legend field", () => {
    it("one dynamic Line measure with two legend items gives two Line series named after the items", () => {
        const m = lineDyn(["Sales", "Quantity"]);
        expect(m.series.map(s => [s.kind, s.name])).toEqual([["line", "Sales"], ["line", "Quantity"]]);
        expect(m.series[0].values).toEqual(INDICATORS.Sales);
        expect(m.series[1].values).toEqual(INDICATORS.Quantity);
        expect(m.legendName).toBe("Indicator");
    });

    it("five legend items give five Line series, each with its own scale", () => {
        const names = ["Sales", "Quantity", "Profit", "Margin", "Average Basket"];
        const m = lineDyn(names);
        expect(m.series.length).toBe(5);
        const scales = resolveScales(m.series);
        const domains = m.series.map(s => scales.get(s.key)!.domain);
        expect(new Set(domains.map(d => d.join())).size).toBe(5);
        // each domain covers only its own series' data
        expect(domains[3][1]).toBeLessThan(100);         // Margin
        expect(domains[0][1]).toBeGreaterThan(4.9e8);    // Sales
    });

    it("one dynamic Column measure with several legend items gives Column series", () => {
        const m = transform(buildGroupedDataView(MONTHS, ["Sales", "Quantity", "Profit"], [
            { name: "Dynamic Metric", role: "columnValues", byMember: pick(["Sales", "Quantity", "Profit"]) },
        ]), deps);
        expect(m.series.map(s => s.kind)).toEqual(["column", "column", "column"]);
        expect(m.series.map(s => s.key)).toEqual(["Sales", "Quantity", "Profit"].map(n => keyOf("column", n)));
    });

    it("dynamic Column and dynamic Line together: members a measure leaves blank are skipped", () => {
        const members = ["Sales", "Quantity", "Profit", "Margin"];
        const m = transform(buildGroupedDataView(MONTHS, members, [
            { name: "Dynamic Column", role: "columnValues", byMember: pick(["Sales", "Quantity"]) },
            { name: "Dynamic Line", role: "lineValues", byMember: pick(["Profit", "Margin"]) },
        ]), deps);
        expect(m.series.map(s => `${s.kind}:${s.name}`)).toEqual(["column:Sales", "column:Quantity", "line:Profit", "line:Margin"]);
    });

    it("a traditional measure next to a dynamic one is drawn once (it does not vary by legend item)", () => {
        const growth = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
        const m = transform(buildGroupedDataView(MONTHS, ["Profit", "Margin"], [
            { name: "Dynamic Metric", role: "lineValues", byMember: pick(["Profit", "Margin"]) },
            { name: "Sales Amount", role: "columnValues", byMember: { Profit: INDICATORS.Sales, Margin: INDICATORS.Sales } },
            { name: "Growth", role: "lineValues", byMember: { Profit: growth, Margin: growth } },
        ]), deps);
        expect(m.series.map(s => s.name)).toEqual(["Sales Amount", "Profit", "Margin", "Growth"]);
        const sales = m.series.find(s => s.name === "Sales Amount")!;
        expect(sales.key).toBe("column|Measures.SalesAmount");
        expect(sales.legendMember).toBeNull();
        expect(sales.selector).toEqual({ metadata: "Measures.SalesAmount" });
    });

    it("traditional multiple measures without a Legend field are unchanged", () => {
        const m = transform(buildDataView(MONTHS, sampleMeasures()), deps);
        expect(m.legendName).toBeNull();
        expect(m.series.length).toBe(5);
        expect(m.series.every(s => s.legendMember === null && "metadata" in s.selector)).toBe(true);
        expect(m.series[0].key).toBe("column|Sum(Fact.SalesAmount)");
    });

    it("a single legend item still produces a series named after the item", () => {
        const m = lineDyn(["Margin"]);
        expect(m.series.map(s => [s.name, s.key])).toEqual([["Margin", keyOf("line", "Margin")]]);
    });

    it("two dynamic measures with the same item names are disambiguated by measure name", () => {
        const m = transform(buildGroupedDataView(MONTHS, ["Sales"], [
            { name: "Actual", role: "columnValues", byMember: pick(["Sales"]) },
            { name: "Target", role: "lineValues", byMember: { Sales: INDICATORS.Profit } },
        ]), deps);
        expect(m.series.map(s => s.name)).toEqual(["Sales · Actual", "Sales · Target"]);
    });
});

describe("per-series configuration of dynamic series", () => {
    const members = ["Sales", "Quantity", "Profit", "Margin"];
    const build = (memberObjects: Record<string, powerbi.DataViewObjects>, order = members) =>
        transform(buildGroupedDataView(MONTHS, order, [
            { name: "Dynamic Column", role: "columnValues", byMember: pick(["Sales", "Quantity"]) },
            { name: "Dynamic Line", role: "lineValues", byMember: pick(["Profit", "Margin"]) },
        ], { memberObjects }), deps);

    it("settings are read from the legend item's own object and persisted with its identity", () => {
        const m = build({ Margin: seriesObjects({ color: { solid: { color: "#123456" } }, rangeMode: "manual", rangeMin: 0, rangeMax: 100 }) });
        const margin = m.series.find(s => s.name === "Margin")!;
        expect(margin.settings.color).toBe("#123456");
        expect(margin.selector).toEqual({ data: [{ key: "series:Margin" }] });
        expect(margin.settingsKey).toBe("m:Margin");
        expect(resolveScales(m.series).get(margin.key)!.domain).toEqual([0, 100]);
    });

    it("the example table: every dynamic series gets its own manual range; none affects another", () => {
        const ranges: Record<string, [number, number]> = { Sales: [0, 5e8], Quantity: [0, 50000], Profit: [0, 1e8], Margin: [0, 100] };
        const objs = Object.fromEntries(Object.entries(ranges).map(([k, [a, b]]) => [k, seriesObjects({ rangeMode: "manual", rangeMin: a, rangeMax: b })]));
        const m = build(objs);
        const scales = resolveScales(m.series);
        for (const s of m.series) expect(scales.get(s.key)!.domain).toEqual(ranges[s.name]);

        const changed = build({ ...objs, Sales: seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 1e9 }) });
        const s2 = resolveScales(changed.series);
        for (const s of changed.series.filter(x => x.name !== "Sales")) expect(s2.get(s.key)!.domain).toEqual(ranges[s.name]);
    });

    it("default colours come from the item name, so they are stable and distinct", () => {
        const m = build({});
        expect(m.series.map(s => s.settings.color)).toEqual(["Sales", "Quantity", "Profit", "Margin"].map(n => `color-of-${n}`));
    });

    it("Show = off on one item hides only that item", () => {
        const m = build({ Quantity: seriesObjects({ show: false }) });
        expect(m.series.filter(s => !s.settings.show).map(s => s.name)).toEqual(["Quantity"]);
    });
});

describe("stable identity of legend items", () => {
    const objs = { Margin: seriesObjects({ color: { solid: { color: "#AA0000" } } }) };
    const keyed = (order: string[], memberObjects: Record<string, powerbi.DataViewObjects> = objs) =>
        new Map(lineDyn(order, { memberObjects }).series.map(s => [s.key, s]));

    it("re-ordering items keeps key → values → settings", () => {
        const a = keyed(["Sales", "Quantity", "Margin"]);
        const b = keyed(["Margin", "Sales", "Quantity"]);
        expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
        for (const [k, s] of a) {
            expect(b.get(k)!.values).toEqual(s.values);
            expect(b.get(k)!.settings.color).toBe(s.settings.color);
        }
        expect(b.get(keyOf("line", "Margin"))!.settings.color).toBe("#AA0000");
    });

    it("adding or removing an item does not change the other items' keys or settings", () => {
        const before = keyed(["Sales", "Margin"]);
        const added = keyed(["Sales", "Profit", "Margin"]);
        const removed = keyed(["Margin"]);
        expect(added.get(keyOf("line", "Margin"))!.settings.color).toBe("#AA0000");
        expect(added.get(keyOf("line", "Sales"))!.values).toEqual(before.get(keyOf("line", "Sales"))!.values);
        expect([...removed.keys()]).toEqual([keyOf("line", "Margin")]);
        expect(removed.get(keyOf("line", "Margin"))!.settings.color).toBe("#AA0000");
    });
});

describe("values of dynamic series", () => {
    it("null / blank values stay null; negative values are kept", () => {
        const withGaps = [5, null, -3, 8, null, -1, 2, 3, 4, 5, 6, 7];
        const m = transform(buildGroupedDataView(MONTHS, ["Growth", "Sales"], [
            { name: "Dynamic Metric", role: "lineValues", byMember: { Growth: withGaps, Sales: INDICATORS.Sales } },
        ]), deps);
        const g = m.series.find(s => s.name === "Growth")!;
        expect(g.values).toEqual(withGaps);
        const d = resolveScales(m.series).get(g.key)!.domain;
        expect(d[0]).toBeLessThan(0);
    });

    it("an item with no values at all for a measure produces no series for it", () => {
        const m = lineDyn(["Sales", "Unknown"]);
        expect(m.series.map(s => s.name)).toEqual(["Sales"]);
    });

    it("highlights are carried per legend item", () => {
        const hl = INDICATORS.Sales.map((v, i) => (i < 3 ? v : null));
        const m = transform(buildGroupedDataView(MONTHS, ["Sales", "Margin"], [
            { name: "Dynamic Metric", role: "columnValues", byMember: pick(["Sales", "Margin"]), highlightsByMember: { Sales: hl, Margin: INDICATORS.Margin.map(() => null) } },
        ]), deps);
        expect(m.hasHighlights).toBe(true);
        expect(m.series[0].highlights).toEqual(hl);
    });

    it("tooltip measures that vary by item are listed per item", () => {
        const m = transform(buildGroupedDataView(MONTHS, ["Sales", "Margin"], [
            { name: "Dynamic Metric", role: "lineValues", byMember: pick(["Sales", "Margin"]) },
            { name: "Target", role: "tooltips", byMember: { Sales: INDICATORS.Profit, Margin: INDICATORS.Quantity } },
            { name: "Stores", role: "tooltips", byMember: { Sales: MONTHS.map(() => 12), Margin: MONTHS.map(() => 12) } },
        ]), deps);
        expect(m.tooltipExtras.map(t => t.name)).toEqual(["Target (Sales)", "Target (Margin)", "Stores"]);
    });
});
