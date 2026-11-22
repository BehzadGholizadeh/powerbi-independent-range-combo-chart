# Project status

_Last updated: 2026-11-22_

Status vocabulary used throughout the project:

| Term | Meaning |
|---|---|
| **Planned** | agreed scope, no code yet |
| **Implemented** | code merged on `main` |
| **Tested (automated)** | covered by passing Vitest unit/integration tests with a fake Power BI host |
| **Validated (Desktop)** | manually verified in Power BI Desktop with the checklist in `test-report.md` |
| **Released** | part of a tagged GitHub Release with a `.pbiviz` asset |

## Current version: 0.1.0 (unreleased)

| Phase | Scope | Implemented | Tested (automated) | Validated (Desktop) | Released |
|---|---|---|---|---|---|
| 0 | Repository and architecture | ✅ | n/a | n/a | n/a |
| 1 | Data mapping and foundational rendering | ✅ | ✅ | ❌ | ❌ |
| 2 | Multiple Column and Line series | ✅ | ✅ | ❌ | ❌ |
| 3 | Independent range engine | ✅ | ✅ | ❌ | ❌ |
| 4 | Formatting and configuration UI | partial — standard axis controls in progress | partial | ❌ | ❌ |
| 5 | Interactions and tooltips | ✅ | ✅ | ❌ | ❌ |
| 6 | Testing and validation | automated suite ✅ | ✅ | ❌ not started | ❌ |
| 7 | Packaging and release | `.pbiviz` builds ✅ | n/a | ❌ | ❌ |

## Next milestone

**Phase 4 — standard axis controls**: separate Column-axis and Line-axis cards, titles, labels, tick marks, axis line,
gridline thickness/style, X-axis title, rotation and label density, all independent of the internal series scales.

Then **Phase 6 — Power BI Desktop validation** using `examples/sample-data.csv` and the checklist in
[test-report.md](test-report.md).

## Technical risks

| Risk | Likelihood | Impact | Mitigation / next step |
|---|---|---|---|
| Behaviour differences between the fake host and Power BI Desktop (formatting containers, selection, tooltips) | medium | high | Phase 6 Desktop validation before any release |
| Formatting containers unsupported in older Desktop versions | low | medium | document the minimum version found during validation |
| Readability with many independent axes | medium | medium | axis controls (Phase 4), outer-axis dropping, data labels |
| SVG performance with thousands of categories × many series | low | medium | data reduction, label/marker thinning; measure in Desktop |
| Users misreading independent scales | medium | medium | per-series coloured axes, tooltips with real values, documentation |
