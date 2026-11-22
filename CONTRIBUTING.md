# Contributing

Thank you for your interest in this project.

1. Open an issue describing the bug or proposal before starting larger changes.
2. Fork, then create a branch named `feature/<topic>` or `fix/<topic>`.
3. Follow [docs/development-guide.md](docs/development-guide.md) — in particular: one scale per series, pure logic
   in the core modules, and never silently rewriting user-entered values.
4. Add or update tests. `npm run build` must pass (type-check, lint, tests, package).
5. Update `CHANGELOG.md` under *Unreleased* and any affected documentation.
6. Open a pull request with a short description of the change and how it was tested.

Please use synthetic or anonymised data in examples, tests and screenshots, and never include credentials or
organisation-specific data.

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).
