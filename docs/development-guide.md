# Development guide

## Prerequisites

* Node.js 18+ (CI: Node 22).
* Optional for `npm start` (live developer visual in the Power BI service): a developer certificate,
  `npx pbiviz install-cert`, which requires PowerShell 7 (`pwsh`) on Windows.

## Setup

```powershell
npm install
```

## Everyday commands

| Command | What it does |
|---|---|
| `npm test` | all Vitest suites |
| `npm run test:watch` | watch mode |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint with `eslint-plugin-powerbi-visuals` |
| `npm run build` | typecheck → tests → `pbiviz package` |
| `npm run harness` | renders the real visual with synthetic data in a browser at http://127.0.0.1:5178 |

## Layout

```
src/                 visual source (see docs/architecture.md §10)
tests/unit/          pure modules: range engine, scales, geometry, model, layout, formatting, tooltips
tests/integration/   the Visual class rendered in jsdom with a fake host
tests/fixtures/      DataView builders and host fakes
examples/            synthetic sample data, browser harness
docs/                architecture, user guide, limitations, status, test report, screenshots
```

## Conventions

* **Pure core, thin shell.** Range calculation, scale resolution, layout and geometry are pure functions with no
  DOM or host access. Put new logic there and test it directly.
* **One scale per series.** Never compute a series position from another series' scale or from an axis object.
* **Never rewrite user values.** Invalid settings are reported (warning line / tooltip), not "fixed".
* **No `const enum` access at runtime** from `powerbi-visuals-api`; use the string literal control names.
* Format pane property names must match `capabilities.json` exactly; add new properties to
  `revertToDefaultDescriptors`.

## Testing notes

* Vitest runs in jsdom. `tests/setup.ts` stubs canvas `getContext`, so text measuring uses a deterministic fallback.
* `powerbi-visuals-utils-*` packages ship extension-less ESM imports; `vitest.config.mts` pre-bundles them.
* The `.less` import of the visual is replaced by an empty module in tests.

## Git workflow

* `main` is kept releasable; CI (type-check, lint, tests, package) must pass.
* Work on `feature/<topic>` or `fix/<topic>` branches and open a pull request.
* Commit messages: `type(scope): summary` — e.g. `feat(axes): …`, `fix(range): …`, `test: …`, `docs: …`, `chore: …`.
* Do not commit `dist/`, `node_modules/`, certificates or local editor configuration (see `.gitignore`).
* Update `CHANGELOG.md` (*Unreleased*) and the relevant docs in the same pull request as the code.

## Versioning and releases

* Semantic Versioning for the project (`package.json`, `CHANGELOG.md`). `pbiviz.json` requires four parts:
  `MAJOR.MINOR.PATCH.0`.
* Release steps:
  1. Update versions in `package.json` and `pbiviz.json`, move *Unreleased* to the new version in `CHANGELOG.md`.
  2. `npm run build`.
  3. Complete the Power BI Desktop validation checklist in `docs/test-report.md`.
  4. Tag `vX.Y.Z` and attach the `.pbiviz` from `dist/` to a GitHub Release.
