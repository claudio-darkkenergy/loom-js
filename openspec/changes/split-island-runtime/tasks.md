## 1. Spike

- [ ] 1.1 Per D1, build core three ways (as today, `join_vars`/`sequences` off for ES, `preserveModules` for ES) and build the islands fixture and the docs app in `auto` against each. Record each variant's shared core chunk, app-route and island-route boot JS in `notes.md`, and pick the variant per D2.

## 2. Core

- [ ] 2.1 Apply the chosen variant in `packages/core/rollup.config.ts` for the ES output only, with a short comment saying why.
- [ ] 2.2 `pnpm -F @loom-js/core build-package`, `test-ci`, `type-check`; check that `dist` still has one `lib/dom` instance across `.` and `./server`.

## 3. Build

- [ ] 3.1 Per D3, a test in `packages/build/tests/islands.test.mjs`: no chunk an app route loads contains the island runtime. Run `test-ci` for build.

## 4. Docs app

- [ ] 4.1 Re-measure docs topics, `/` and `/benchmarks` in `app` and `auto` with the `upgrade-on-navigation` method, and record in `notes.md`. If topics match and the navigation condition in that change's D9 now holds, switch to `auto`; otherwise keep `app` and update the `loom.config.ts` comment.

## 5. Release

- [ ] 5.1 Core patch changeset; `check-release-sync`.
- [ ] 5.2 SOLID-AUDIT-REPORT and skill-config only if files or conventions changed.
