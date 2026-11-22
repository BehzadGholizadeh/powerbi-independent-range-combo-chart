import powerbi from "powerbi-visuals-api";
import { beforeEach, describe, expect, it } from "vitest";
import { Visual } from "../../src/visual";
import { buildDataView, createFakeHost, MONTHS, sampleMeasures, seriesObjects, updateOptions } from "../fixtures/fakes";

let element: HTMLElement;
let visual: Visual;

beforeEach(() => {
    element = document.createElement("div");
    document.body.replaceChildren(element);
    const fake = createFakeHost();
    visual = new Visual({ element, host: fake.host } as unknown as powerbi.extensibility.visual.VisualConstructorOptions);
});

function render(objects: powerbi.DataViewObjects = {}, measures = sampleMeasures(), w = 1000, h = 450) {
    visual.update(updateOptions(buildDataView(MONTHS, measures, objects), w, h));
}
const q = (sel: string) => Array.from(element.querySelectorAll(sel));
const plotH = () => Number(element.querySelector("rect.msc-overlay")!.getAttribute("height"));
const key = (name: string, kind: "column" | "line") => `${kind}|Sum(Fact.${name.replace(/\s/g, "")})`;

/** Position of every bar/marker relative to the plot height: 0 = bottom, 1 = top. */
function relativeGeometry(): number[] {
    const h = plotH();
    const bars = q("rect.msc-bar").map(r => 1 - Number(r.getAttribute("y")) / h);
    const markers = q("circle.msc-marker").map(c => 1 - Number(c.getAttribute("cy")) / h);
    return [...bars, ...markers];
}

describe("hiding axes never changes how series are positioned", () => {
    it("same relative geometry with all axes shown and all axes hidden", () => {
        render();
        const shown = relativeGeometry();
        expect(q("g.msc-axis").length).toBe(5);
        render({ columnAxis: { show: false }, lineAxis: { show: false }, categoryAxis: { show: false } });
        const hidden = relativeGeometry();
        expect(q("g.msc-axis").length).toBe(0);
        expect(q("text.msc-x-label").length).toBe(0);
        expect(hidden.length).toBe(shown.length);
        hidden.forEach((v, i) => expect(v).toBeCloseTo(shown[i], 6));
    });

    it("per-series 'Show value axis' off hides that axis only; the series is still drawn", () => {
        const ms = sampleMeasures();
        ms[0].objects = seriesObjects({ showAxis: false });
        render({}, ms);
        expect(q(`g.msc-axis[data-key="${key("Sales Amount", "column")}"]`).length).toBe(0);
        expect(q(`g.msc-col-series[data-key="${key("Sales Amount", "column")}"] rect.msc-bar`).length).toBe(12);
    });
});

describe("value axis formatting", () => {
    it("labels, tick marks, axis line and title can each be hidden", () => {
        render({ columnAxis: { showLabels: false } });
        const col = element.querySelector(`g.msc-axis[data-kind="column"]`)!;
        expect(col.querySelectorAll("text.msc-tick-label").length).toBe(0);
        expect(col.querySelectorAll("line.msc-axis-line").length).toBe(1);
        expect(col.querySelectorAll("line.msc-tick").length).toBeGreaterThan(0);
        // line axes unaffected
        expect(element.querySelector(`g.msc-axis[data-kind="line"]`)!.querySelectorAll("text.msc-tick-label").length).toBeGreaterThan(0);

        render({ columnAxis: { showTicks: false, showLine: false, showTitle: false } });
        const c2 = element.querySelector(`g.msc-axis[data-kind="column"]`)!;
        expect(c2.querySelectorAll("line.msc-tick").length).toBe(0);
        expect(c2.querySelectorAll("line.msc-axis-line").length).toBe(0);
        expect(c2.querySelectorAll("text.msc-axis-title").length).toBe(0);
        expect(c2.querySelectorAll("text.msc-tick-label").length).toBeGreaterThan(0);
    });

    it("custom label and line colours replace series colours when 'Use series colors' is off", () => {
        render({ lineAxis: { useSeriesColor: false, color: { solid: { color: "#333333" } }, lineColor: { solid: { color: "#999999" } } } });
        const ax = element.querySelector(`g.msc-axis[data-kind="line"]`)!;
        expect(ax.querySelector("text.msc-tick-label")!.getAttribute("fill")).toBe("#333333");
        expect(ax.querySelector("line.msc-axis-line")!.getAttribute("stroke")).toBe("#999999");
        // column axes still use their series colour
        expect(element.querySelector(`g.msc-axis[data-kind="column"] text.msc-tick-label`)!.getAttribute("fill")).not.toBe("#333333");
    });

    it("title font size and per-series title text", () => {
        const ms = sampleMeasures();
        ms[2].objects = seriesObjects({ axisTitle: "Margin %" });
        render({ lineAxis: { titleFontSize: 14 } }, ms);
        const t = element.querySelector(`g.msc-axis[data-key="${key("Profit Margin", "line")}"] text.msc-axis-title`)!;
        expect(t.textContent).toBe("Margin %");
        expect(Number(t.getAttribute("font-size"))).toBeCloseTo(18.7, 1);
    });
});

describe("gridlines", () => {
    it("drawn from the internal scale even when all axes are hidden", () => {
        render({ columnAxis: { show: false }, lineAxis: { show: false } });
        expect(q("line.msc-gridline").length).toBeGreaterThan(1);
    });

    it("thickness, style and colour are applied; can be turned off", () => {
        render({ gridlines: { thickness: 2, style: "dashed", color: { solid: { color: "#ABCDEF" } } } });
        const g = element.querySelector("line.msc-gridline")!;
        expect(g.getAttribute("stroke-width")).toBe("2");
        expect(g.getAttribute("stroke-dasharray")).toBe("8,6");
        expect(g.getAttribute("stroke")).toBe("#ABCDEF");
        render({ gridlines: { show: false } });
        expect(q("line.msc-gridline").length).toBe(0);
    });
});

describe("X-axis formatting", () => {
    it("title shows the category field name or custom text", () => {
        render({ categoryAxis: { showTitle: true } });
        expect(element.querySelector("text.msc-x-title")!.textContent).toBe("Month");
        render({ categoryAxis: { showTitle: true, titleText: "Fiscal month" } });
        expect(element.querySelector("text.msc-x-title")!.textContent).toBe("Fiscal month");
    });

    it("vertical rotation, tick marks, label interval, axis line toggle", () => {
        render({ categoryAxis: { rotation: "90", showTicks: true, labelInterval: 2, showLine: false } });
        const labels = q("text.msc-x-label");
        expect(labels.length).toBe(6);
        expect(labels[0].getAttribute("transform")).toContain("rotate(-90)");
        expect(q("line.msc-x-tick").length).toBe(6);
        expect(q("line.msc-x-baseline").length).toBe(0);
    });

    it("labels can be hidden while keeping the axis line", () => {
        render({ categoryAxis: { showLabels: false } });
        expect(q("text.msc-x-label").length).toBe(0);
        expect(q("line.msc-x-baseline").length).toBe(1);
    });
});

describe("format pane", () => {
    it("separate Column-axis, Line-axis and Gridlines cards with On/Off switches", () => {
        render();
        const cards = visual.getFormattingModel().cards as powerbi.visuals.FormattingCard[];
        for (const uid of ["xCard", "columnAxisCard", "lineAxisCard", "gridCard"]) {
            const c = cards.find(x => x.uid === uid)!;
            expect(c.topLevelToggle).toBeDefined();
            expect(c.groups.length).toBeGreaterThan(0);
        }
    });

    it("custom colour pickers appear only when series colours are off", () => {
        const props = (objects: powerbi.DataViewObjects) => {
            render(objects);
            const card = (visual.getFormattingModel().cards as powerbi.visuals.FormattingCard[]).find(c => c.uid === "columnAxisCard")!;
            return card.groups.flatMap(g => ((g as powerbi.visuals.FormattingGroup).slices ?? []).map(s =>
                ((s as powerbi.visuals.SimpleVisualFormattingSlice).control.properties as { descriptor: { propertyName: string } }).descriptor.propertyName));
        };
        expect(props({})).not.toContain("color");
        expect(props({ columnAxis: { useSeriesColor: false } })).toEqual(expect.arrayContaining(["color", "lineColor"]));
    });

    it("per-series axis title is in the Series ranges & axes card", () => {
        render();
        const card = (visual.getFormattingModel().cards as powerbi.visuals.FormattingCard[]).find(c => c.uid === "rangeCard")!;
        const item = (card.groups[0] as powerbi.visuals.FormattingGroup).container!.containerItems[0];
        const names = item.slices!.map(s => (s.control.properties as { descriptor: { propertyName: string } }).descriptor.propertyName);
        expect(names).toContain("axisTitle");
    });
});
