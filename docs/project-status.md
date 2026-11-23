# Project status

_Last updated: 2026-11-23_

Status vocabulary used throughout the project:

| Term | Meaning |
|---|---|
| **Planned** | agreed scope, no code yet |
| **Implemented** | code merged on `main` |
| **Tested (automated)** | covered by passing Vitest unit/integration tests with a fake Power BI host |
| **Validated (Desktop)** | manually verified in Power BI Desktop with the checklist in `test-report.md` |
| **Released** | part of a tagged GitHub Release with a `.pbiviz` asset |

## Current version: 0.1.0 (unreleased) + Unreleased changes (axis controls, #6)

| Phase | Scope | Implemented | Tested (automated) | Validated (Desktop) | Released |
|---|---|---|---|---|---|
| 0 | Repository and architecture | ✅ | n/a | n/a | n/a |
| 1 | Data mapping and foundational rendering | ✅ | ✅ | ❌ | ❌ |
| 2 | Multiple Column and Line series | ✅ | ✅ | ❌ | ❌ |
| 3 | Independent range engine | ✅ | ✅ | ❌ | ❌ |
| 4 | Formatting and configuration UI (incl. standard axis controls, #6) | ✅ | ✅ | ❌ | ❌ |
| 5 | Interactions and tooltips | ✅ | ✅ | ❌ | ❌ |
| 4b | Dynamic multi-select Legend (#11) — branch `feature/dynamic-multiselect-legend`, not merged | ✅ (branch) | ✅ | ❌ | ❌ |
| 6 | Testing and validation | automated suite ✅ | ✅ | ❌ not started | ❌ |
| 7 | Packaging and release | `.pbiviz` builds ✅ | n/a | ❌ | ❌ |

## Next milestone

**Phase 6 — Power BI Desktop validation** using `examples/sample-data.csv` and the checklist in
[test-report.md](test-report.md).

## Technical risks

| Risk | Likelihood | Impact | Mitigation / next step |
|---|---|---|---|
| Behaviour differences between the fake host and Power BI Desktop (formatting containers, selection, tooltips) | medium | high | Phase 6 Desktop validation before any release |
| Formatting containers unsupported in older Desktop versions | low | medium | document the minimum version found during validation |
| Per-legend-item settings (selector from `withSeries`) not stored/returned by Desktop as expected | medium | high | Desktop checklist items 22–23 before merging/releasing |
| Grouped data view differs from the fake (e.g. objects location, group naming) | medium | high | Desktop checklist items 18–26 |
| Readability with many independent axes | medium | medium | axis visibility controls, outer-axis dropping, data labels |
| SVG performance with thousands of categories × many series | low | medium | data reduction, label/marker thinning; measure in Desktop |
| Users misreading independent scales | medium | medium | per-series coloured axes, tooltips with real values, documentation |
