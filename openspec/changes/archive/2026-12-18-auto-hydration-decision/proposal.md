# Proposal

## Why

Under `render.hydrate.mode: 'auto'` the build picks islands for every route whose root isn't interactive, whether or not islands pay off. Whether they pay off is a separate question, and today it's answered by hand: the docs app pins `mode: 'app'` after scratch puppeteer runs, a `notes.md` table and a config comment (`upgrade-on-navigation`, `split-island-runtime`). The measurements showed islands can cost more than they save: docs topics load 1.0 KB more in an islands build, and the first navigation from an island page is slower than a document load (as is the app's own SPA navigation). Every app would have to repeat that work to use `auto` safely.

The rule the docs app applied is mechanical, so the build can apply it: islands only when islands load less JS on the island routes, the app routes get no heavier, and the upgrade navigation is no slower than the in-app navigation app mode would do instead. (The docs app's rule compared the upgrade to a document load; both navigations fetch the target's data, so that comparison judged SPA routing rather than islands.)

## What Changes

- `auto` becomes a measured decision. After the islands build renders, the build checks the three conditions against the app-only build it already made first. If all hold, the islands build stands. If any fails, the build falls back to app hydration for every route `auto` chose islands for, rebuilds without those islands, and says which condition failed, with the numbers.
- The conditions are computed from the build output, not timed in a browser. Conditions 1 and 2 compare gzip bytes of each route's boot closure across the two builds. Condition 3 counts what the upgrade adds over an in-app navigation, the app JS the island page didn't load at boot, and requires it to fit a budget that intent preload can load before the click: `render.hydrate.upgradeBudgetKb`, default 20 KB gzip (slow 4G over a typical hover-to-click lead).
- The build report gains a decision line, and `server/manifest.json` records the decision and each check's figures. `loom prerender` reads the recorded decision instead of reporting "the build has no islands entry".
- Explicit choices skip the analysis: `mode: 'app'`, `mode: 'islands'` and `hydrate.routes` pins behave as today.
- The docs app drops its explicit `mode: 'app'` and lets `auto` decide; the build reports `app` with the failed conditions.
- **BREAKING (behavior):** an app on the default `auto` whose islands fail a condition now hydrates as `app` where it used to hydrate as islands. Apps that want islands regardless pin them with `mode: 'islands'` or `hydrate.routes`.

## Capabilities

### New Capabilities

- `hydration-decision`: how `auto` decides between islands and app hydration for a build: the three conditions, how each is measured from the output, the fallback, and how the decision is reported and recorded.

### Modified Capabilities

- `island-delivery`: "Hydration mode follows the probe" — under `auto`, the probe proposes islands and the decision confirms or rejects them. "The report and manifest describe client cost" — the manifest records the decision.
- `app-island-hydration`: "The hydration mode is a measured choice" — the docs app leaves `mode` at `auto` and the build's decision replaces the hand measurement and the config comment.

## Impact

- `packages/build`: new `src/hydration-decision.ts` (the checks); `src/islands-files.ts` reads an app-only build too (app closure and page chunks without an islands entry); `src/prerender.ts` measures the first build before the rebuild, decides after the second render and runs the fallback; `src/build.ts` gets a fallback rebuild; `src/manifest.ts` records the decision; tests in `tests/islands.test.mjs`, with the islands fixture pinning islands where a test is about island mechanics rather than the decision.
- No new package and no new dependency: the checks reuse the closure and gzip reading the report already does.
- `apps/loom/loom.config.ts`: drops `mode: 'app'` and its comment.
- Docs: the `build-tool` and `hydration` topics, `docs/content-map.md`, CLAUDE.md's docs-app sentence, skill-config.
- Changesets: build minor (behavior change under the default), create patch if the release-sync check asks for it.
