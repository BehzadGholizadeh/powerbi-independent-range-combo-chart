import powerbi from "powerbi-visuals-api";
import { beforeEach, describe, expect, it } from "vitest";
import { Visual } from "../../src/visual";
import { buildDataView, createFakeHost, FakeSelectionId, MONTHS, sampleMeasures, seriesObjects, updateOptions, MeasureSpec } from "../fixtures/fakes";

let element: HTMLElement;
let fake: ReturnType<typeof createFakeHost>;
let visual: Visual;

function create(highContrast = false, allowInteractions = true) {
    element = document.createElement("div");
    document.body.replaceChildren();
    document.body.appendChild(element);
    fake = createFakeHost({ highContrast, allowInteractions });
    visual = new Visual({ element, host: fake.host } as unknown as powerbi.extensibility.visual.VisualConstructorOptions);
}

function render(measures: MeasureSpec[], categories: powerbi.PrimitiveValue[] = MONTHS, w = 900, h = 450, globals?: powerbi.DataViewObjects) {
    visual.update(updateOptions(buildDataView(categories, measures, globals), w, h));
}

const q = (sel: string) => Array.from(element.querySelectorAll(sel));
const bars = (key?: string) => q(key ? `g.msc-col-series[data-key="${key}"] rect.msc-bar` : "rect.msc-bar");
const keyOf = (name: string, kind: "column" | "line") => `${kind}|Sum(Fact.${name.replace(/\s/g, "")})`;
const flush = () => new Promise(r => setTimeout(r, 0));

function mouse(type: string, opts: MouseEventInit = {}) {
    const overlay = element.querySelector("rect.msc-overlay")!;
    overlay.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 0, clientY: 10, ...opts }));
}
/** clientX that hits category i (jsdom getBoundingClientRect() is all zeros). */
function xOfCategory(i: number): number {
    const label = q("text.msc-x-label")[i] as SVGTextElement | undefined;
    const t = label?.getAttribute("transform") ?? "";
    const m = /translate\(([-\d.]+)/.exec(t);
    return m ? Number(m[1]) : 0;
}

beforeEach(() => create());

describe("rendering scenarios", () => {
    it("one column series and one line series", () => {
        render([
            { name: "Sales", role: "columnValues", values: MONTHS.map((_, i) => (i + 1) * 100) },
            { name: "Margin", role: "lineValues", values: MONTHS.map((_, i) => i % 3) },
        ]);
        expect(bars().length).toBe(12);
        expect(q("path.msc-line").length).toBe(1);
        expect(q("circle.msc-marker").length).toBe(12);
        expect(q("g.msc-axis").length).toBe(2);
        expect(q("g.msc-legend-item:not(.msc-legend-control)").length).toBe(2);
        expect(fake.raw.eventService.renderingFinished).toHaveBeenCalled();
    });

    it("multiple column series are clustered side by side within each category", () => {
        render(sampleMeasures().filter(m => m.role === "columnValues"));
        const a = bars(keyOf("Sales Amount", "column"));
        const b = bars(keyOf("Sales Quantity", "column"));
        expect(a.length).toBe(12);
        expect(b.length).toBe(12);
        const ax = Number(a[0].getAttribute("x")), aw = Number(a[0].getAttribute("width"));
        expect(Number(b[0].getAttribute("x"))).toBeGreaterThanOrEqual(ax + aw);
    });

    it("multiple line series each get their own path", () => {
        render(sampleMeasures().filter(m => m.role === "lineValues"));
        expect(q("g.msc-line-series").length).toBe(3);
        expect(q("path.msc-line").length).toBe(3);
    });

    it("columns and lines together, with very different magnitudes, all use the full plot height", () => {
        render(sampleMeasures(), MONTHS, 1200, 500);
        const plotH = Number(element.querySelector("rect.msc-overlay")!.getAttribute("height"));
        // The tallest bar of EACH column series reaches near the top, despite 10,000x magnitude difference.
        for (const name of ["Sales Amount", "Sales Quantity"]) {
            const tallest = Math.max(...bars(keyOf(name, "column")).map(r => Number(r.getAttribute("height"))));
            expect(tallest / plotH).toBeGreaterThan(0.7);
        }
        // Every line spans a large part of the height too (no compression to a flat line).
        for (const name of ["Profit Margin", "Average Basket Value", "Customer Count"]) {
            const ys = q(`g.msc-line-series[data-key="${keyOf(name, "line")}"] circle.msc-marker`).map(c => Number(c.getAttribute("cy")));
            expect((Math.max(...ys) - Math.min(...ys)) / plotH).toBeGreaterThan(0.5);
        }
        expect(q("g.msc-axis").length).toBe(5);
    });

    it("negative values draw below the zero line", () => {
        render([{ name: "Profit", role: "columnValues", values: [100, -50, 0] }], ["A", "B", "C"]);
        const [pos, neg, zero] = bars();
        const posBottom = Number(pos.getAttribute("y")) + Number(pos.getAttribute("height"));
        expect(Number(neg.getAttribute("y"))).toBeCloseTo(posBottom, 5); // negative starts at the zero line
        expect(Number(zero.getAttribute("height"))).toBe(0);
    });

    it("null / missing values: no bar and a gap in the line", () => {
        render([
            { name: "S", role: "columnValues", values: [1, null, 3, 4] },
            { name: "L", role: "lineValues", values: [1, 2, null, 4] },
        ], ["A", "B", "C", "D"]);
        expect(bars().length).toBe(3);
        expect(q("path.msc-line").length).toBe(1); // [A,B] is a path; D is isolated → marker only
        expect(q("circle.msc-marker").length).toBe(3);
    });

    it("values outside a manual range: clipped with indicators (default)", () => {
        render([
            { name: "S", role: "columnValues", values: [50, 150, -10], objects: seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 100 }) },
            { name: "L", role: "lineValues", values: [50, 250, 60], objects: seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 100 }) },
        ], ["A", "B", "C"]);
        expect(bars().length).toBe(3);
        expect(q("path.msc-ind-col").length).toBe(2);
        expect(q("path.msc-ind-line").length).toBe(1);
        expect(q("circle.msc-marker").length).toBe(2); // the out-of-range point has an indicator, not a marker
        const plotH = Number(element.querySelector("rect.msc-overlay")!.getAttribute("height"));
        expect(Number(bars()[1].getAttribute("y"))).toBe(0);
        expect(Number(bars()[1].getAttribute("height"))).toBeCloseTo(plotH);
    });

    it("values outside a manual range: hidden when configured", () => {
        render([
            { name: "S", role: "columnValues", values: [50, 150, -10], objects: seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 100, outOfRange: "hide" }) },
        ], ["A", "B", "C"]);
        expect(bars().length).toBe(1);
        expect(q("path.msc-indicator").length).toBe(0);
    });

    it("invalid manual range shows a visible warning (values are not silently changed)", () => {
        render([{ name: "S", role: "columnValues", values: [1, 2], objects: seriesObjects({ rangeMode: "manual", rangeMin: 10, rangeMax: 5 }) }], ["A", "B"]);
        const w = element.querySelector("text.msc-warnings")!.textContent!;
        expect(w).toContain("S:");
        expect(w).toContain("10");
        const axisLabels = q("g.msc-axis text.msc-tick-label").map(t => t.textContent);
        expect(axisLabels).not.toContain("10");
    });

    it("warnings can be switched off", () => {
        render([{ name: "S", role: "columnValues", values: [1, 2], objects: seriesObjects({ rangeMode: "manual", rangeMin: 10, rangeMax: 5 }) }], ["A", "B"], 900, 450, { general: { showWarnings: false } });
        expect(element.querySelector("text.msc-warnings")!.textContent).toBe("");
    });

    it("axis tick labels reflect each series' own range", () => {
        const measures: MeasureSpec[] = [
            { name: "Amount", role: "columnValues", values: [1e8, 4e8], objects: seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 500000000 }) },
            { name: "Margin", role: "lineValues", values: [10, 40], objects: seriesObjects({ rangeMode: "manual", rangeMin: 0, rangeMax: 100 }) },
        ];
        render(measures, ["A", "B"]);
        const labels = (key: string) => q(`g.msc-axis[data-key="${key}"] text.msc-tick-label`).map(t => t.textContent);
        expect(labels(keyOf("Amount", "column"))).toContain("500M");
        expect(labels(keyOf("Margin", "line"))).toContain("100");
    });
});

describe("visibility", () => {
    it("series hidden in the format pane are not drawn, not in the legend, and others re-cluster", () => {
        const ms = sampleMeasures();
        render(ms.filter(m => m.role === "columnValues"));
        const fullWidth = Number(bars(keyOf("Sales Quantity", "column"))[0].getAttribute("width"));
        create();
        ms[0].objects = seriesObjects({ show: false });
        render(ms.filter(m => m.role === "columnValues"));
        expect(bars(keyOf("Sales Amount", "column")).length).toBe(0);
        expect(q("g.msc-legend-item").length).toBe(1);
        expect(q("g.msc-axis").length).toBe(1);
        expect(Number(bars(keyOf("Sales Quantity", "column"))[0].getAttribute("width"))).toBeGreaterThan(fullWidth * 1.8);
    });

    it("legend click toggles a series off and on (session-level)", () => {
        render(sampleMeasures());
        const key = keyOf("Profit Margin", "line");
        const item = element.querySelector(`g.msc-legend-item[data-key="${key}"]`)!;
        item.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(q(`g.msc-line-series[data-key="${key}"]`).length).toBe(0);
        expect(element.querySelector(`g.msc-legend-item[data-key="${key}"]`)!.getAttribute("opacity")).toBe("0.55");
        // others unaffected
        expect(q("g.msc-line-series").length).toBe(2);
        element.querySelector(`g.msc-legend-item[data-key="${key}"]`)!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(q(`g.msc-line-series[data-key="${key}"]`).length).toBe(1);
    });

    it("hiding every series leaves an empty but valid chart", () => {
        render([{ name: "S", role: "columnValues", values: [1, 2] }], ["A", "B"]);
        element.querySelector("g.msc-legend-item")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(bars().length).toBe(0);
        expect(q("g.msc-legend-item").length).toBe(1);
    });
});

describe("resizing", () => {
    it("re-renders to the new viewport", () => {
        const ms = sampleMeasures();
        for (const [w, h] of [[1200, 600], [600, 300], [300, 200], [1200, 600]]) {
            render(ms, MONTHS, w, h);
            const svg = element.querySelector("svg")!;
            expect(Number(svg.getAttribute("width"))).toBe(w);
            expect(Number(svg.getAttribute("height"))).toBe(h);
            const overlay = element.querySelector("rect.msc-overlay")!;
            expect(Number(overlay.getAttribute("width"))).toBeLessThanOrEqual(w);
            expect(bars().length).toBe(24);
        }
    });

    it("very small viewport hides outer axes and says so", () => {
        render(sampleMeasures(), MONTHS, 260, 220);
        expect(q("g.msc-axis").length).toBeLessThan(5);
        expect(element.querySelector("text.msc-warnings")!.textContent).toContain("hidden");
    });
});

describe("tooltips", () => {
    it("hover shows all visible series for the category under the mouse", () => {
        render(sampleMeasures());
        mouse("mousemove", { clientX: xOfCategory(3) });
        const call = fake.raw.tooltipService.show.mock.calls.at(-1)![0];
        expect(call.dataItems.map((d: powerbi.extensibility.VisualTooltipDataItem) => d.displayName)).toHaveLength(5);
        expect(call.dataItems[0].header).toBe("Apr");
        expect(call.dataItems[0].value).toBe("$450,000,000");
        expect((call.identities[0] as FakeSelectionId).key).toBe("cat:3");
        mouse("mouseleave");
        expect(fake.raw.tooltipService.hide).toHaveBeenCalled();
    });
});

describe("selection and cross-filtering", () => {
    it("click selects a category and dims the others", async () => {
        render(sampleMeasures());
        mouse("click", { clientX: xOfCategory(2) });
        await flush();
        expect(fake.selectionManager.select).toHaveBeenCalledWith(expect.objectContaining({ key: "cat:2" }), false);
        const salesBars = bars(keyOf("Sales Amount", "column"));
        expect(salesBars[2].getAttribute("opacity")).toBe("1");
        expect(salesBars[0].getAttribute("opacity")).toBe("0.35");
    });

    it("ctrl-click multi-selects", async () => {
        render(sampleMeasures());
        mouse("click", { clientX: xOfCategory(1) });
        await flush();
        mouse("click", { clientX: xOfCategory(4), ctrlKey: true });
        await flush();
        expect(fake.selectionManager.select).toHaveBeenLastCalledWith(expect.objectContaining({ key: "cat:4" }), true);
        const b = bars(keyOf("Sales Amount", "column"));
        expect([b[1], b[4]].every(r => r.getAttribute("opacity") === "1")).toBe(true);
        expect(b[0].getAttribute("opacity")).toBe("0.35");
    });

    it("selection set from outside (bookmarks) is reflected", () => {
        render(sampleMeasures());
        fake.fireSelectCallback([new FakeSelectionId("cat:7")]);
        const b = bars(keyOf("Sales Amount", "column"));
        expect(b[7].getAttribute("opacity")).toBe("1");
        expect(b[6].getAttribute("opacity")).toBe("0.35");
    });

    it("background click clears the selection", async () => {
        render(sampleMeasures());
        fake.fireSelectCallback([new FakeSelectionId("cat:7")]);
        element.querySelector("svg")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await flush();
        expect(fake.selectionManager.clear).toHaveBeenCalled();
        expect(bars(keyOf("Sales Amount", "column")).every(r => r.getAttribute("opacity") === "1")).toBe(true);
    });

    it("right-click opens the Power BI context menu for the category", () => {
        render(sampleMeasures());
        mouse("contextmenu", { clientX: xOfCategory(5) });
        expect(fake.selectionManager.showContextMenu).toHaveBeenCalledWith(expect.objectContaining({ key: "cat:5" }), expect.anything());
    });

    it("cross-highlighting: highlighted part drawn over a faded full bar", () => {
        render([{ name: "S", role: "columnValues", values: [100, 100], highlights: [40, null] }], ["A", "B"]);
        expect(bars()[0].getAttribute("opacity")).toBe("0.4");
        const hl = q("rect.msc-bar-hl");
        expect(hl.length).toBe(1);
        expect(Number(hl[0].getAttribute("height"))).toBeLessThan(Number(bars()[0].getAttribute("height")));
    });
});

describe("keyboard and host capabilities", () => {
    const key = (k: string, opts: KeyboardEventInit = {}) =>
        element.querySelector("rect.msc-overlay")!.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...opts }));

    it("arrow keys move the focused category and Enter selects it", async () => {
        render(sampleMeasures());
        key("ArrowRight"); key("ArrowRight"); key("ArrowRight"); key("ArrowLeft");
        expect(element.querySelector("rect.msc-overlay")!.getAttribute("aria-valuetext")).toBe("Feb");
        expect(element.querySelector("rect.msc-hover")!.getAttribute("opacity")).not.toBe("0");
        key("Enter");
        await flush();
        expect(fake.selectionManager.select).toHaveBeenCalledWith(expect.objectContaining({ key: "cat:1" }), false);
        key("Escape");
        await flush();
        expect(fake.selectionManager.clear).toHaveBeenCalled();
    });

    it("legend items are focusable buttons toggled with Enter", () => {
        render(sampleMeasures());
        const item = element.querySelector("g.msc-legend-item:not(.msc-legend-control)")!;
        expect(item.getAttribute("tabindex")).toBe("0");
        item.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        expect(element.querySelector("g.msc-legend-item:not(.msc-legend-control)")!.getAttribute("aria-checked")).toBe("false");
    });

    it("no selection or legend toggling when the host disallows interactions (dashboard tiles)", async () => {
        create(false, false);
        render(sampleMeasures());
        mouse("click", { clientX: xOfCategory(2) });
        element.querySelector("g.msc-legend-item")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await flush();
        expect(fake.selectionManager.select).not.toHaveBeenCalled();
        expect(q("g.msc-col-series").length).toBe(2);
    });
});

describe("misc", () => {
    it("empty data view shows the landing message", () => {
        visual.update(updateOptions(undefined));
        const msg = element.querySelector(".msc-message") as HTMLElement;
        expect(msg.style.display).toBe("flex");
        expect(msg.textContent).toContain("Column values");
        expect(bars().length).toBe(0);
    });

    it("data labels are drawn per series when enabled", () => {
        render([
            { name: "S", role: "columnValues", format: "#,0", values: [1000, 2000], objects: seriesObjects({ showLabels: true, displayUnits: "1" }) },
            { name: "L", role: "lineValues", values: [1, 2], objects: seriesObjects({ showLabels: false }) },
        ], ["A", "B"]);
        const labels = q("text.msc-label");
        expect(labels.map(l => l.textContent)).toEqual(["1,000", "2,000"]);
    });

    it("line style, width and transparency are applied", () => {
        render([{ name: "L", role: "lineValues", values: [1, 2, 3], objects: seriesObjects({ lineStyle: "dashed", lineWidth: 3, transparency: 50, color: { solid: { color: "#ABCDEF" } } }) }], ["A", "B", "C"]);
        const p = element.querySelector("path.msc-line")!;
        expect(p.getAttribute("stroke")).toBe("#ABCDEF");
        expect(p.getAttribute("stroke-width")).toBe("3");
        expect(p.getAttribute("stroke-dasharray")).toBe("9,6");
        expect(p.getAttribute("stroke-opacity")).toBe("0.5");
    });

    it("high-contrast mode uses the theme foreground colour", () => {
        create(true);
        render([{ name: "S", role: "columnValues", values: [1, 2] }], ["A", "B"]);
        expect(element.querySelector("g.msc-col-series")!.getAttribute("fill")).toBe("#FFFF00");
    });

    it("getFormattingModel returns a per-series container", () => {
        render(sampleMeasures());
        const fm = visual.getFormattingModel();
        const card = fm.cards[0] as powerbi.visuals.FormattingCard;
        expect((card.groups[0] as powerbi.visuals.FormattingGroup).container!.containerItems.length).toBe(5);
    });

    it("thousands of categories render without error", () => {
        const n = 3000;
        const cats = Array.from({ length: n }, (_, i) => `C${i}`);
        render([
            { name: "S", role: "columnValues", values: cats.map((_, i) => Math.sin(i / 50) * 1000) },
            { name: "L", role: "lineValues", values: cats.map((_, i) => i) },
        ], cats, 1200, 500);
        expect(bars().length).toBe(n);
        // x-axis labels are thinned
        expect(q("text.msc-x-label").length).toBeLessThan(n / 5);
    });
});
