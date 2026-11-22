const cache = new Map<string, number>();
let ctx: CanvasRenderingContext2D | null | undefined;

function context(): CanvasRenderingContext2D | null {
    if (ctx !== undefined) return ctx;
    try {
        const c = typeof document !== "undefined" ? document.createElement("canvas") : null;
        // jsdom has no canvas implementation – getContext throws or returns null there.
        ctx = c ? c.getContext("2d") : null;
    } catch {
        ctx = null;
    }
    return ctx;
}

export const FONT_FAMILY = "'Segoe UI', wf_segoe-ui_normal, helvetica, arial, sans-serif";

/** Width of `text` in px for the given font size (pt-ish px values as used by Power BI). */
export function measureText(text: string, fontSizePx: number): number {
    const key = `${fontSizePx}|${text}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const c = context();
    let w: number;
    if (c) {
        c.font = `${fontSizePx}px ${FONT_FAMILY}`;
        w = c.measureText(text).width;
    } else {
        w = text.length * fontSizePx * 0.58; // deterministic fallback (tests / no canvas)
    }
    if (cache.size > 5000) cache.clear();
    cache.set(key, w);
    return w;
}

export function truncate(text: string, maxWidth: number, fontSizePx: number): string {
    if (measureText(text, fontSizePx) <= maxWidth) return text;
    const ell = "…";
    let lo = 0;
    let hi = text.length;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (measureText(text.slice(0, mid) + ell, fontSizePx) <= maxWidth) lo = mid;
        else hi = mid - 1;
    }
    return lo <= 0 ? "" : text.slice(0, lo) + ell;
}

/** Power BI font sizes are in pt; convert to px. */
export function ptToPx(pt: number): number {
    return Math.round((pt * 96) / 72 * 10) / 10;
}
