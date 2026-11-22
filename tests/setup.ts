// jsdom has no canvas; make getContext return null quietly so text measuring uses its deterministic fallback.
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement["getContext"];
