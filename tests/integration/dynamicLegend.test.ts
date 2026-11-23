import powerbi from "powerbi-visuals-api";
import { beforeEach, describe, expect, it } from "vitest";
import { Visual } from "../../src/visual";
import { LEGEND_ALL, LEGEND_NONE } from "../../src/rendering/layout";
import { buildGroupedDataView, createFakeHost, INDICATORS, MONTHS, pick, seriesObjects, updateOptions } from "../fixtures/fakes";

let element: HTMLElement;
let visual: Visual;
let fake: ReturnType<typeof createFakeHost>;

const MEMBERS = ["Sales", "Quantity", "Profit", "Margin"];
const COL = "Measures.DynamicColumn";
const LINE = "Measures.DynamicLine";
const colKey = (m: string) => `column|${COL}|m:${m}`;
const lineKey = (m: string) => `line|${LINE}|m:${m}`;

function create(allowInteractions = true) {
    element = document.createElement("div");
    document.body.replaceChildren(element);
    fake = createFakeHost({ allowInteractions });
    visual = new Visual({ element, host: fake.host } as unknown as powerbi.extensibility.visual.VisualConstructorOptions);
}
beforeEach(() => create());

function render(opts: { members?: string[]; memberObjects?: Record<string, powerbi.DataViewObjects>; global?: powerbi.DataViewObjects } = {}) {
    const members = opts.members ?? MEMBERS;
    const dv = buildGroupedDataView(MONTHS, members, [
        { name: "Dynamic Column", role: "columnValues", byMember: pick(["Sales", "Quantity"].filter(m => members.includes(m))) },
        { name: "Dynamic Line", role: "lineValues", byMember: pick(["Profit", "Margin"].filter(m => members.includes(m))) },
    ], { memberObjects: opts.memberObjects, globalObjects: opts.global });
    visual.update(updateOptions(dv, 1000, 450));
}
const q = (sel: string) => Array.from(element.querySelectorAll(sel));
const item = (key: string) => element.querySelector(`g.msc-legend-item[data-key="${key}"]`)!;
const click = (key: string) => item(key).dispatchEvent(new MouseEvent("click", { bubbles: true }));
const seriesItems = () => q("g.msc-legend-item:not(.msc-legend-control)");
const drawnKeys = () => [...q("g.msc-col-series"), ...q("g.msc-line-series")]
    .filter(g => g.querySelector("rect.msc-bar, path"))
    .map(g => g.getAttribute("data-key"));
const plotH = () => Number(element.querySelector("rect.msc-overlay")!.getAttribute("height"));
const barYs = (key: string) => q(`g.msc-col-series[data-key="${key}"] rect.msc-bar`).map(r => Number(r.getAttribute("y")) / plotH());

describe("dynamic Legend renders one series per legend item", () => {
    it("two dynamic Column series and two dynamic Line series, each in the legend with its own checkbox", () => {
        render();
        expect(q("g.msc-col-series").length).toBe(2);
        expect(q("g.msc-line-series").length).toBe(2);
        expect(seriesItems().map(e => e.textContent)).toEqual(["Sales", "Quantity", "Profit", "Margin"]);
        expect(seriesItems().every(e => e.getAttribute("role") === "checkbox" && e.getAttribute("aria-checked") === "true")).toBe(true);
        expect(q("rect.msc-legend-check").length).toBe(4);
        // each item a distinct colour
        const fills = q("rect.msc-legend-check").map(r => r.getAttribute("fill"));
        expect(new Set(fills).size).toBe(4);
    });

    it("every dynamic series has its own value axis", () => {
        render();
        expect(q("g.msc-axis").map(a => a.getAttribute("data-key")).sort()).toEqual(
            [colKey("Sales"), colKey("Quantity"), lineKey("Profit"), lineKey("Margin")].sort());
    });
});

describe("multi-select legend", () => {
    it("clicking several items hides each one; earlier choices are kept (no Ctrl needed)", () => {
        render();
        click(colKey("Quantity"));
        click(lineKey("Margin"));
        expect(item(colKey("Quantity")).getAttribute("aria-checked")).toBe("false");
        expect(item(lineKey("Margin")).getAttribute("aria-checked")).toBe("false");
        expect(item(colKey("Sales")).getAttribute("aria-checked")).toBe("true");
        expect(drawnKeys().sort()).toEqual([colKey("Sales"), lineKey("Profit")].sort());
        click(colKey("Quantity"));
        expect(drawnKeys().sort()).toEqual([colKey("Sales"), colKey("Quantity"), lineKey("Profit")].sort());
    });

    it("hiding one item does not change another item's scale", () => {
        render();
        const before = barYs(colKey("Sales"));
        click(colKey("Quantity"));
        click(lineKey("Profit"));
        barYs(colKey("Sales")).forEach((v, i) => expect(v).toBeCloseTo(before[i], 6));
    });

    it("None hides every series (empty but valid chart); All shows every series again (reset)", () => {
        render();
        expect(item(LEGEND_ALL).textContent).toBe("All");
        click(LEGEND_NONE);
        expect(drawnKeys()).toEqual([]);
        expect(seriesItems().every(e => e.getAttribute("aria-checked") === "false")).toBe(true);
        expect(q("g.msc-legend-item").length).toBe(6);
        click(LEGEND_ALL);
        expect(drawnKeys().length).toBe(4);
    });

    it("legend toggling never calls the selection manager (no report filter is changed)", () => {
        render();
        click(colKey("Sales"));
        click(LEGEND_NONE);
        click(LEGEND_ALL);
        expect(fake.selectionManager.select).not.toHaveBeenCalled();
        expect(fake.selectionManager.clear).not.toHaveBeenCalled();
    });

    it("Space toggles an item from the keyboard", () => {
        render();
        item(lineKey("Profit")).dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
        expect(item(lineKey("Profit")).getAttribute("aria-checked")).toBe("false");
    });

    it("hidden state follows the item, not its position, when items are re-ordered, added or removed", () => {
        render();
        click(lineKey("Margin"));
        render({ members: ["Margin", "Profit", "Quantity", "Sales"] });
        expect(item(lineKey("Margin")).getAttribute("aria-checked")).toBe("false");
        expect(item(lineKey("Profit")).getAttribute("aria-checked")).toBe("true");
        render({ members: ["Sales", "Margin"] });
        expect(item(lineKey("Margin")).getAttribute("aria-checked")).toBe("false");
        expect(drawnKeys()).toEqual([colKey("Sales")]);
    });

    it("All / None buttons can be switched off in the format pane, and are absent on dashboard tiles", () => {
        render({ global: { legend: { showControls: false } } });
        expect(q("g.msc-legend-control").length).toBe(0);
        create(false);
        render();
        expect(q("g.msc-legend-control").length).toBe(0);
        click(colKey("Sales"));
        expect(drawnKeys().length).toBe(4);
    });
});

describe("format pane and settings for dynamic series", () => {
    it("one container item per legend item, persisted on the item's identity", () => {
        render();
        const cards = visual.getFormattingModel().cards as powerbi.visuals.FormattingCard[];
        const range = cards.find(c => c.uid === "rangeCard")!;
        const items = (range.groups[0] as powerbi.visuals.FormattingGroup).container!.containerItems;
        expect(items.map(i => i.displayName)).toEqual(["Sales (Column)", "Quantity (Column)", "Profit (Line)", "Margin (Line)"]);
        const sel = (items[3].slices![0].control.properties as { descriptor: { selector: unknown } }).descriptor.selector;
        expect(sel).toEqual({ data: [{ key: "series:Margin" }] });
    });

    it("colour and manual range set on one item apply to that item only", () => {
        render({ memberObjects: { Quantity: seriesObjects({ color: { solid: { color: "#00AA00" } }, rangeMode: "manual", rangeMin: 0, rangeMax: 100000 }) } });
        expect(element.querySelector(`g.msc-col-series[data-key="${colKey("Quantity")}"]`)!.getAttribute("fill")).toBe("#00AA00");
        expect(element.querySelector(`g.msc-col-series[data-key="${colKey("Sales")}"]`)!.getAttribute("fill")).not.toBe("#00AA00");
        // Quantity max 50,000 in a 0–100,000 range → bar at about half the plot height
        const qy = barYs(colKey("Quantity"));
        expect(1 - Math.min(...qy)).toBeCloseTo(0.5, 1);
    });
});

describe("axes with dynamic series", () => {
    it("hiding every axis keeps each dynamic series' relative geometry", () => {
        render();
        const shown = [colKey("Sales"), colKey("Quantity")].flatMap(barYs);
        render({ global: { columnAxis: { show: false }, lineAxis: { show: false }, categoryAxis: { show: false } } });
        expect(q("g.msc-axis").length).toBe(0);
        const hidden = [colKey("Sales"), colKey("Quantity")].flatMap(barYs);
        hidden.forEach((v, i) => expect(v).toBeCloseTo(shown[i], 6));
        expect(q("g.msc-line-series path").length).toBeGreaterThan(0);
    });

    it("negative and blank values in a dynamic series render without errors", () => {
        const dv = buildGroupedDataView(MONTHS, ["Growth", "Sales"], [
            { name: "Dynamic Column", role: "columnValues", byMember: { Growth: [5, null, -3, 8, null, -1, 2, 3, 4, 5, 6, 7], Sales: INDICATORS.Sales } },
        ]);
        visual.update(updateOptions(dv, 1000, 450));
        expect(q(`g.msc-col-series[data-key="column|${COL}|m:Growth"] rect.msc-bar`).length).toBe(10);
    });
});
