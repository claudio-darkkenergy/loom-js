# Tasks

## 1. Settle the open question

- [x] 1.1 Confirm condition 3's baseline (in-app navigation) and condition 2's strictness (0 bytes) with the user; `design.md` D3 and the `hydration-decision` spec updated.
- [x] 1.2 Condition 3 as a byte total can never pass (found in apply); replaced with the upgrade budget (`render.hydrate.upgradeBudgetKb`, default 20 KB), confirmed with the user.

## 2. Measure an app-only build

- [x] 2.1 Split `readIslandsFiles` into `readBuildFiles(outDir)` (app closure, page chunks, gzip, with or without an islands entry) and the islands parts on top; keep the report's figures unchanged.
- [x] 2.2 In `prerender`, read each rendered route's A₀ (the module scripts its shell loads, with static imports) from the first build, after the probe and before the rebuild.

## 3. The decision

- [x] 3.1 `src/hydration-decision.ts`: pure checks over measured sizes and `navigation`, returning the mode and one result per check with its worst route and figures. Unit tests for each check passing and failing, `navigation: 'document'`, and pinned routes excluded.
- [x] 3.2 Decide once the islands build is bundled, before rendering again; on rejection, rebuild the client with an islands entry for pinned sources only (or none) and render again with the rejected routes as `app`.
- [x] 3.3 Report: the decision line after the route lines; rejected routes' lines say islands were rejected.
- [x] 3.4 Manifest: top-level `hydrate: { mode, source, checks }`; `loom prerender` reports the recorded decision.

## 4. Tests

- [x] 4.1 Islands fixture: pin islands with `hydrate.routes` in the tests about island mechanics, so they don't depend on the decision.
- [x] 4.2 Build tests: the fixture under plain `auto` is rejected on check 2 with `/app`'s figures; a rejected build has no islands entry and every shell scripts the app entry; a pinned route survives a rejection with an islands entry for its components only; check 3 fails when the upgrade's app JS exceeds `upgradeBudgetKb` and passes with `navigation: 'document'`; an invalid budget fails the config; `loom prerender` reports the recorded decision.
- [x] 4.3 A passing case: a fixture config whose app routes share no chunks with the islands (or no app routes) keeps islands.

## 5. Docs app

- [x] 5.1 Drop `mode: 'app'` and its comment from `apps/loom/loom.config.ts`; build and confirm the decision line reports `app` with check 2 failing, and record check 3's figures, and every route line agrees.
- [x] 5.2 Record the docs app's build time before and after (the fallback adds a client build).

## 6. Docs and release

- [x] 6.1 `build-tool` topic: the decision, its checks, the report line and the manifest field. `hydration` topic: "When islands pay off" points at the build's decision instead of hand measurements.
- [x] 6.2 `docs/content-map.md`, CLAUDE.md's docs-app sentence, `.claude/skills/skill-config.md`, SOLID audit entry for the new module.
- [x] 6.3 Changesets: build minor (behavior change under the default `auto`); create patch if `check-release-sync` asks.
- [x] 6.4 `pnpm build`, `test-ci` for build, create and loom, `format:check`, `openspec validate --strict`.
- [x] 6.5 After the code is on main, push and publish the `build-tool` and `hydration` topics.
