// Bundles the browser harness with esbuild (shipped with Vite) into ONE self-contained HTML file.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

const out = await build({
    entryPoints: ["examples/browser-harness/harness.ts"],
    bundle: true,
    write: false,
    format: "iife",
    target: "es2020",
    loader: { ".less": "empty" },
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, "<\/script");
const html = readFileSync("examples/browser-harness/index.template.html", "utf8").replace("/*__BUNDLE__*/", () => js);
writeFileSync("examples/browser-harness/harness.html", html);
console.log("wrote examples/browser-harness/harness.html");
