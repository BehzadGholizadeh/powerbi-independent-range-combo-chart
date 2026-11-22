// Runs the Vitest suite and regenerates docs/test-report.md from its JSON results.
// Usage: npm run test:report
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

mkdirSync(".tmp", { recursive: true });
try {
    execSync("npx vitest run --reporter=json --outputFile=.tmp/test-results.json", { stdio: "ignore" });
} catch {
    // failing tests still produce a JSON file; the report shows the failures
}
const r = JSON.parse(readFileSync(".tmp/test-results.json", "utf8"));
const scenarios = JSON.parse(readFileSync("scripts/test-scenarios.json", "utf8"));

const byFile = new Map();
for (const f of r.testResults) {
    const file = "tests/" + f.name.replace(/\\/g, "/").split("/tests/")[1];
    for (const a of f.assertionResults) {
        if (!byFile.has(file)) byFile.set(file, []);
        byFile.get(file).push({ suite: a.ancestorTitles.join(" › "), title: a.title, status: a.status });
    }
}

const date = new Date().toISOString().slice(0, 10);
const vitestVersion = JSON.parse(readFileSync("node_modules/vitest/package.json", "utf8")).version;
const out = [];
out.push("# Test report", "");
out.push(`Generated ${date} by \`npm run test:report\` · Vitest ${vitestVersion} (jsdom) · Node ${process.version}`, "");
out.push(`**Automated result: ${r.numPassedTests} / ${r.numTotalTests} passed, ${r.numFailedTests} failed.**`, "");
out.push("> Automated tests use a fake Power BI host that follows the API typings. They do **not** replace validation in",
    "> Power BI Desktop — see the [Desktop checklist](#power-bi-desktop-validation-checklist), which has not been executed yet.", "");

out.push("## Requirement scenarios → tests", "", "| Scenario | Covered by |", "|---|---|");
for (const [s, c] of scenarios) out.push(`| ${s} | ${c} |`);
out.push("", "Range calculations are tested independently from rendering: `tests/unit/rangeEngine.test.ts` and",
    "`tests/unit/scaleResolver.test.ts` import only the pure range modules (no DOM, no host).", "");

out.push(readFileSync("scripts/test-report-manual.md", "utf8").trim(), "");

out.push("## All automated test cases", "");
for (const file of [...byFile.keys()].sort()) {
    const cases = byFile.get(file);
    const ok = cases.filter(c => c.status === "passed").length;
    out.push(`### ${file} — ${ok}/${cases.length} passed`, "", "| Suite | Test | Result |", "|---|---|---|");
    for (const c of cases) out.push(`| ${c.suite} | ${c.title.replace(/\|/g, "/")} | ${c.status === "passed" ? "✅ pass" : "❌ " + c.status} |`);
    out.push("");
}
writeFileSync("docs/test-report.md", out.join("\n"));
console.log(`docs/test-report.md: ${r.numPassedTests}/${r.numTotalTests} passed`);
process.exit(r.numFailedTests ? 1 : 0);
