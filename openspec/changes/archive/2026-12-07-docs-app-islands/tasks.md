# Tasks

## 1. Baseline

- [x] 1.1 Build the docs app from main into an isolated out dir and record, per route, the hydration line, the app entry closure gzip and the scripts per shell. Keep the report lines for the docs walkthrough's "before".

## 2. Shell

- [x] 2.1 `useSearchShortcut` moves into `DocsSearchHost`, which renders a box so it has a range to hydrate (D1, D3).
- [x] 2.2 Title syncing becomes `syncDocumentTitle()` in `logic/document-title.ts`, started from the boot's `onAppMounted`; `use-document-title` removed (D1).
- [x] 2.3 New exported `SiteHeader` (no props) with the brand cluster, the `layoutState` effect, the top nav and `SearchTrigger`, and its CSS module; `PageLayout` keeps no signals of its own (D2).
- [x] 2.4 Exported `RouteButton` with plain-JSON props; `HeroBanner` renders CTAs through it and the home page passes no `route` (D4).
- [x] 2.5 `createBenchResults()` and the exported `BenchResultsView` owning it; `use-bench-results` removed (D5).

## 3. Measure and decide

- [x] 3.1 Auto-mode build: `/` and `/benchmarks` report islands; record boot JS and main-thread script time against the app build (D6).
- [x] 3.2 `render: { hydrate: { mode: 'app' } }` in `loom.config.ts` with the reason; every route reports `app (explicit)` and no islands entry is built (D6).
- [x] 3.3 Browser check on the production build: CTA and header links navigate client-side, Cmd/Ctrl+K and the trigger open search, benchmark results render, titles follow navigation (topic titles need the API, unchanged here).
- [x] 3.4 `notes.md`: baseline, auto-mode and final numbers, the spike's lifts, and the dropped scope with its reasons.

## 4. Docs

- [x] 4.1 `docs/topics/11-hydration.md`: "From app to islands" with the `PageLayout` before/after code, the before and auto-mode report lines, and the two lift fixes (D7).
- [x] 4.2 `docs/topics/11-hydration.md`: "When islands pay off" with the measured numbers, and "Limitations" with each limit and its remedy; `15-build-tool.md` links to them; `docs/content-map.md` (D7).
- [x] 4.3 Push and publish `hydration` and `build-tool` once the code is on main.

## 5. Verification

- [x] 5.1 `pnpm -F @loom-js/loom type-check test-ci`, `pnpm build`, `pnpm format:check`, `openspec validate --strict`; CLAUDE.md's docs-app hydration note updated; `SOLID-AUDIT-REPORT.md` entry for the new app modules.
