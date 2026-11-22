import { defineConfig, Plugin } from "vitest/config";

// powerbi-visuals-utils-* ship ESM with extension-less relative imports (written for Webpack),
// which Node's strict ESM loader rejects. Pre-bundle them with Vite's dependency optimizer.
const pbiUtils = [
    "powerbi-visuals-utils-formattingutils",
    "powerbi-visuals-utils-typeutils",
    "powerbi-visuals-utils-dataviewutils",
];

// The visual imports its .less stylesheet (compiled by pbiviz/webpack); tests don't need it.
const ignoreLess: Plugin = {
    name: "ignore-less",
    enforce: "pre",
    resolveId(id) { return id.endsWith(".less") ? "\0empty-less" : null; },
    load(id) { return id === "\0empty-less" ? "export default {}" : null; },
};

export default defineConfig({
    plugins: [ignoreLess],
    test: {
        environment: "jsdom",
        include: ["tests/**/*.test.ts"],
        setupFiles: ["tests/setup.ts"],
        deps: {
            optimizer: {
                web: { enabled: true, include: pbiUtils },
                ssr: { enabled: true, include: pbiUtils },
            },
        },
    },
});
