import powerbi from "powerbi-visuals-api";
import { beforeEach, describe, expect, it } from "vitest";
import { Visual } from "../../src/visual";
import { LEGEND_COL_ALL, LEGEND_COL_NONE, LEGEND_LINE_ALL, LEGEND_LINE_NONE } from "../../src/rendering/layout";
import {
    buildDualLegendDataView, buildGroupedDataView, createFakeHost, INDICATORS, MONTHS, pick, seriesObjects, updateOptions,
} from "../fixtures/fakes";

let element: HTMLElement;
let visual: Visual;
let fake: ReturnType<typeof createFakeHost>;

const COL_MEMBERS = ["Sales", "Quantity"];
const LINE_MEMBERS = ["Profit", "Margin"];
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

function render(opts: {
    colMembers?: string[];
    lineMembers?: string[];
    colObjects?: Record<string, powerbi.DataViewObjects>;
    lineObjects?: Record<string, powerbi.DataViewObjects>;
    global?: powerbi.DataViewObjects;
} = {}) {
    const colM = opts.colMembers ?? COL_MEMBERS;
    const lineM = opts.lineMembers ?? LINE_MEMBERS;
    const dv = buildDualLegendDataView(MONTHS, colM, lineM, [
        { name: "Dynamic Column", role: "columnValues", byMember: pick(colM) },
        { name: "Dynamic Line", role: "lineValues", byMember: pick(lineM) },
    ], { columnMemberObjects: opts.colObjects, lineMemberObjects: opts.lineObjects, globalObjects: opts.global });
    visual.update(updateOptions(dv, 1000, 450));
}

const q = (sel: string) => Array.from(element.querySelectorAll(sel));
const item = (key: string) => element.querySelector(`g.msc-legend-item[data-key="${key}"]`)!;
const click = (key: string) => item(key).dispatchEvent(new MouseEvent("click", { bubbles: true }));
const colPanelItems = () => q("g.msc-legend-column g.msc-legend-item:not(.msc-legend-control)");
const linePanelItems = () => q("g.msc-legend-line g.msc-legend-item:not(.msc-legend-control)");
const seriesItems = () => q("g.msc-legend-item:not(.msc-legend-control)");
const drawnKeys = () => [...q("g.msc-col-series"), ...q("g.msc-line-series")]
    .filter(g => g.querySelector("rect.msc-bar, path"))
    .map(g => g.getAttribute("data-key"));
const plotH = () => Number(element.querySelector("rect.msc-overlay")!.getAttribute("height"));
const barYs = (key: string) => q(`g.msc-col-series[data-key="${key}"] rect.msc-bar`).map(r => Number(r.getAttribute("y")) / plotH());

describe("two independent Legend panels", () => {
    it("renders two separate Legend panels: Column Legend and Line Legend", () => {
        render();
        expect(q("g.msc-legend-panel").length).toBe(2);
        expect(element.querySelector("g.msc-legend-column")).not.toBeNull();
        expect(element.querySelector("g.msc-legend-line")).not.toBeNull();
        expect(colPanelItems().map(e => e.textContent)).toEqual(["Sales", "Quantity"]);
        expect(linePanelItems().map(e => e.textContent)).toEqual(["Profit", "Margin"]);
        expect(q("g.msc-col-series").length).toBe(2);
        expect(q("g.msc-line-series").length).toBe(2);
        expect(seriesItems().every(e => e.getAttribute("role") === "checkbox" && e.getAttribute("aria-checked") === "true")).toBe(true);
        const fills = q("rect.msc-legend-check").map(r => r.getAttribute("fill"));
        expect(new Set(fills).size).toBe(4);
    });

    it("every dynamic series has its own value axis", () => {
        render();
        expect(q("g.msc-axis").map(a => a.getAttribute("data-key")).sort()).toEqual(
            [colKey("Sales"), colKey("Quantity"), lineKey("Profit"), lineKey("Margin")].sort());
    });

    it("works when only Column Legend is populated (Line Legend empty)", () => {
        const dv = buildGroupedDataView(MONTHS, ["Sales", "Quantity"], [
            { name: "Dynamic Column", role: "columnValues", byMember: pick(["Sales", "Quantity"]) },
        ], { legendRole: "columnLegend" });
        visual.update(updateOptions(dv, 1000, 450));
        expect(q("g.msc-legend-panel").length).toBe(1);
        expect(element.querySelector("g.msc-legend-column")).not.toBeNull();
        expect(element.querySelector("g.msc-legend-line")).toBeNull();
        expect(colPanelItems().map(e => e.textContent)).toEqual(["Sales", "Quantity"]);
    });

    it("works when only Line Legend is populated (Column Legend empty)", () => {
        const dv = buildGroupedDataView(MONTHS, ["Profit", "Margin"], [
            { name: "Dynamic Line", role: "lineValues", byMember: pick(["Profit", "Margin"]) },
        ], { legendRole: "lineLegend" });
        visual.update(updateOptions(dv, 1000, 450));
        expect(q("g.msc-legend-panel").length).toBe(1);
        expect(element.querySelector("g.msc-legend-line")).not.toBeNull();
        expect(element.querySelector("g.msc-legend-column")).toBeNull();
        expect(linePanelItems().map(e => e.textContent)).toEqual(["Profit", "Margin"]);
    });
});

describe("independent multi-select interactions", () => {
    it("Column Legend multi-select and Line Legend multi-select work independently without affecting each other", () => {
        render();
        click(colKey("Quantity"));
        click(lineKey("Margin"));
        expect(item(colKey("Quantity")).getAttribute("aria-checked")).toBe("false");
        expect(item(lineKey("Margin")).getAttribute("aria-checked")).toBe("false");
        expect(item(colKey("Sales")).getAttribute("aria-checked")).toBe("true");
        expect(item(lineKey("Profit")).getAttribute("aria-checked")).toBe("true");
        expect(drawnKeys().sort()).toEqual([colKey("Sales"), lineKey("Profit")].sort());
        click(colKey("Quantity"));
        expect(drawnKeys().sort()).toEqual([colKey("Sales"), colKey("Quantity"), lineKey("Profit")].sort());
    });

    it("Column None / All controls only affect Column series; Line series stay untouched", () => {
        render();
        expect(item(LEGEND_COL_ALL).textContent).toBe("All");
        click(LEGEND_COL_NONE);
        expect(colPanelItems().every(e => e.getAttribute("aria-checked") === "false")).toBe(true);
        expect(linePanelItems().every(e => e.getAttribute("aria-checked") === "true")).toBe(true);
        expect(drawnKeys().sort()).toEqual([lineKey("Profit"), lineKey("Margin")].sort());

        click(lineKey("Margin"));
        click(LEGEND_COL_ALL);
        expect(colPanelItems().every(e => e.getAttribute("aria-checked") === "true")).toBe(true);
        // Margin must remain hidden when Column All is clicked
        expect(item(lineKey("Margin")).getAttribute("aria-checked")).toBe("false");
        expect(drawnKeys().sort()).toEqual([colKey("Sales"), colKey("Quantity"), lineKey("Profit")].sort());
    });

    it("Line None / All controls only affect Line series; Column series stay untouched", () => {
        render();
        click(colKey("Sales"));
        click(LEGEND_LINE_NONE);
        expect(linePanelItems().every(e => e.getAttribute("aria-checked") === "false")).toBe(true);
        expect(item(colKey("Sales")).getAttribute("aria-checked")).toBe("false");
        expect(item(colKey("Quantity")).getAttribute("aria-checked")).toBe("true");
        expect(drawnKeys()).toEqual([colKey("Quantity")]);

        click(LEGEND_LINE_ALL);
        expect(linePanelItems().every(e => e.getAttribute("aria-checked") === "true")).toBe(true);
        // Sales must remain hidden when Line All is clicked
        expect(item(colKey("Sales")).getAttribute("aria-checked")).toBe("false");
    });

    it("hiding one item does not change another item's scale", () => {
        render();
        const before = barYs(colKey("Sales"));
        click(colKey("Quantity"));
        click(lineKey("Profit"));
        barYs(colKey("Sales")).forEach((v, i) => expect(v).toBeCloseTo(before[i], 6));
    });

    it("legend toggling never calls the selection manager (no report filter is changed)", () => {
        render();
        click(colKey("Sales"));
        click(LEGEND_COL_NONE);
        click(LEGEND_LINE_NONE);
        click(LEGEND_COL_ALL);
        click(LEGEND_LINE_ALL);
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
        render({ colMembers: ["Quantity", "Sales"], lineMembers: ["Margin", "Profit"] });
        expect(item(lineKey("Margin")).getAttribute("aria-checked")).toBe("false");
        expect(item(lineKey("Profit")).getAttribute("aria-checked")).toBe("true");
        render({ colMembers: ["Sales"], lineMembers: ["Margin"] });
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

    it("Column Legend and Line Legend panels can be hidden independently in the format pane", () => {
        render({ global: { legend: { showColumnLegend: false } } });
        expect(element.querySelector("g.msc-legend-column")).toBeNull();
        expect(element.querySelector("g.msc-legend-line")).not.toBeNull();

        render({ global: { legend: { showColumnLegend: true, showLineLegend: false } } });
        expect(element.querySelector("g.msc-legend-column")).not.toBeNull();
        expect(element.querySelector("g.msc-legend-line")).toBeNull();
    });
});

describe("format pane and settings for dynamic series", () => {
    it("one container item per legend item, persisted on each item's identity", () => {
        render();
        const cards = visual.getFormattingModel().cards as powerbi.visuals.FormattingCard[];
        const range = cards.find(c => c.uid === "rangeCard")!;
        const items = (range.groups[0] as powerbi.visuals.FormattingGroup).container!.containerItems;
        expect(items.map(i => i.displayName)).toEqual(["Sales (Column)", "Quantity (Column)", "Profit (Line)", "Margin (Line)"]);
        const sel = (items[3].slices![0].control.properties as { descriptor: { selector: unknown } }).descriptor.selector;
        expect(sel).toEqual({ data: [{ key: "series:Margin" }] });
    });

    it("colour and manual range set on one item apply to that item only", () => {
        render({ colObjects: { Quantity: seriesObjects({ color: { solid: { color: "#00AA00" } }, rangeMode: "manual", rangeMin: 0, rangeMax: 100000 }) } });
        expect(element.querySelector(`g.msc-col-series[data-key="${colKey("Quantity")}"]`)!.getAttribute("fill")).toBe("#00AA00");
        expect(element.querySelector(`g.msc-col-series[data-key="${colKey("Sales")}"]`)!.getAttribute("fill")).not.toBe("#00AA00");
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
        ], { legendRole: "columnLegend" });
        visual.update(updateOptions(dv, 1000, 450));
        expect(q(`g.msc-col-series[data-key="column|${COL}|m:Growth"] rect.msc-bar`).length).toBe(10);
    });
});
