/* Test doubles for the Power BI host and DataView. */
import powerbi from "powerbi-visuals-api";
import { vi } from "vitest";
export * from "./dataBuilders";

export class FakeSelectionId {
    constructor(public key: string) {}
    equals(other: FakeSelectionId): boolean { return !!other && other.key === this.key; }
    includes(other: FakeSelectionId): boolean { return this.equals(other); }
    getKey(): string { return this.key; }
    getSelector(): powerbi.data.Selector { return this.key.startsWith("series:") ? ({ data: [{ key: this.key }] } as unknown as powerbi.data.Selector) : {}; }
    getSelectorsByColumn(): powerbi.data.Selector { return {}; }
    hasIdentity(): boolean { return true; }
}

const PALETTE = ["#118DFF", "#12239E", "#E66C37", "#6B007B", "#E044A7", "#744EC2", "#D9B300", "#D64550"];

export function createFakeHost(opts: { highContrast?: boolean; allowInteractions?: boolean } = {}) {
    const colorMap = new Map<string, string>();
    let selected: FakeSelectionId[] = [];
    let onSelect: ((ids: powerbi.extensibility.ISelectionId[]) => void) | null = null;

    const selectionManager = {
        select: vi.fn((id: FakeSelectionId, multi?: boolean) => {
            if (multi) {
                selected = selected.some(s => s.equals(id)) ? selected.filter(s => !s.equals(id)) : [...selected, id];
            } else {
                selected = selected.length === 1 && selected[0].equals(id) ? [] : [id];
            }
            return Promise.resolve(selected);
        }),
        clear: vi.fn(() => { selected = []; return Promise.resolve({}); }),
        getSelectionIds: vi.fn(() => selected),
        hasSelection: vi.fn(() => selected.length > 0),
        showContextMenu: vi.fn(() => Promise.resolve({})),
        toggleExpandCollapse: vi.fn(),
        registerOnSelectCallback: vi.fn((cb: (ids: powerbi.extensibility.ISelectionId[]) => void) => { onSelect = cb; }),
    };

    const host = {
        locale: "en-US",
        hostCapabilities: { allowInteractions: opts.allowInteractions ?? true },
        createSelectionIdBuilder: () => {
            let key = "all";
            const b = {
                withCategory: (_c: unknown, i: number) => { key = `cat:${i}`; return b; },
                withMeasure: () => b,
                withSeries: (_v: unknown, g: { name?: unknown }) => { key = `series:${String(g?.name)}`; return b; },
                withTable: () => b,
                withMatrixNode: () => b,
                createSelectionId: () => new FakeSelectionId(key),
            };
            return b;
        },
        createSelectionManager: () => selectionManager,
        colorPalette: {
            isHighContrast: !!opts.highContrast,
            foreground: { value: "#FFFF00" },
            background: { value: "#000000" },
            foregroundSelected: { value: "#00FFFF" },
            hyperlink: { value: "#00FFFF" },
            getColor: (k: string) => {
                if (!colorMap.has(k)) colorMap.set(k, PALETTE[colorMap.size % PALETTE.length]);
                return { value: colorMap.get(k)! };
            },
            reset: () => undefined,
        },
        tooltipService: { enabled: () => true, show: vi.fn(), move: vi.fn(), hide: vi.fn() },
        eventService: { renderingStarted: vi.fn(), renderingFinished: vi.fn(), renderingFailed: vi.fn() },
        persistProperties: vi.fn(),
    };
    return {
        host: host as unknown as powerbi.extensibility.visual.IVisualHost,
        raw: host,
        selectionManager,
        fireSelectCallback: (ids: FakeSelectionId[]) => { selected = ids; onSelect?.(ids as unknown as powerbi.extensibility.ISelectionId[]); },
    };
}

export function updateOptions(dataView: powerbi.DataView | undefined, width = 800, height = 400): powerbi.extensibility.visual.VisualUpdateOptions {
    return {
        viewport: { width, height },
        dataViews: dataView ? [dataView] : [],
        type: 2,
        viewMode: 1,
        editMode: 0,
    } as unknown as powerbi.extensibility.visual.VisualUpdateOptions;
}

