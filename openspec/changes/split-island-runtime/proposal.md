## Why

In an islands build, the island runtime (`hydrateIslands` and the upgrade) lands in the core chunk that every page loads, including app-hydrated pages that never call it. The docs app's topics load 2.1 KB more gzip in `auto` mode than in `app` mode for that reason, which is one of the two reasons `upgrade-on-navigation` kept the docs app on `app`.

## What Changes

- App-hydrated routes in an islands build load no island runtime code, and island routes load no app-only core code that their islands don't reach.
- The fix sits in how `@loom-js/core` is packaged for bundlers. The likely cause is that terser joins core's top-level declarations into a few large statements, so a bundler can't put the island runtime in a different chunk from the code around it. A spike confirms the cause before choosing between:
    - keeping top-level declarations separate in the ES output;
    - shipping the ES output as one module per source file.
- No API changes. Import paths stay the same.
- The docs app is measured again in `auto`. If topics no longer grow, D9's other condition (navigation speed) decides the mode.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `island-delivery`: a new requirement that each route loads only the core code its hydration mode reaches, with the report figure as the check.

## Impact

- **Core:** `packages/core/rollup.config.ts` (ES output options); `package.json` only if the output layout changes.
- **Build:** a test in `tests/islands.test.mjs` that app-route chunks carry no island runtime.
- **Docs app:** a re-measure recorded in the change's `notes.md`, and the `loom.config.ts` comment if the decision changes.
- **Releases:** core patch changeset (no API change).
