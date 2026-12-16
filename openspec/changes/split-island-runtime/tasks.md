## 1. Spike

- [x] 1.1 Per D1, compare core builds on the islands fixture and record each variant's app-route and island-route boot JS in `notes.md`.

## 2. Core

- [x] 2.1 Per D2, add `src/islands.ts` as the `@loom-js/core/islands` entry (rollup input, typings, `package.json` exports) and stop re-exporting `hydrateIslands` from `src/index.ts`. Point the island specs at the new entry.
- [x] 2.2 `pnpm -F @loom-js/core build-package`, `test-ci`, `type-check`, `type-check-tests`.

## 3. Build

- [x] 3.1 `islands-entry.ts` imports `hydrateIslands` from `@loom-js/core/islands`. Per D3, a test in `tests/islands.test.mjs`: the app route's boot scripts carry no island runtime. Run `test-ci` for build.

## 4. Docs app

- [x] 4.1 Re-measure docs topics, `/` and `/benchmarks` in `app` and `auto`, plus the CTA navigation, and record in `notes.md`. Decide per the `app-island-hydration` rule and update the `loom.config.ts` comment.

## 5. Docs and release

- [x] 5.1 `docs/topics/11-hydration.md`: the `@loom-js/core/islands` import, corrected numbers in "When islands pay off". `docs/content-map.md`: the new entry.
- [x] 5.2 Changesets: core minor (breaking move), build patch; `check-release-sync`.
- [x] 5.3 SOLID-AUDIT-REPORT entry for `src/islands.ts`; `.claude/skills/skill-config.md` core entries; CLAUDE.md docs app paragraph.
- [x] 5.4 Full verification: `pnpm build`, `test-ci` for core, build, create, loom and devtools, `format:check`, `openspec validate --strict`.
- [ ] 5.5 After the code is on main, push and publish the `hydration` topic.
