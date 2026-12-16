## Why

In an islands build, the island runtime (`hydrateIslands` and the upgrade) lands in the core chunk that every page loads, including app-hydrated pages that never call it. The docs app's topics load 2.1 KB more gzip in `auto` mode than in `app` mode for that reason, which is one of the two reasons `upgrade-on-navigation` kept the docs app on `app`.

## What Changes

- **BREAKING:** `hydrateIslands` and its types move from `@loom-js/core` to a new `@loom-js/core/islands` entry. The build's generated islands entry imports it from there. Apps that call `hydrateIslands` themselves change one import.
- App-hydrated routes in an islands build load no island runtime code.
- The docs app is measured again in `auto` and its mode decided by the recorded rule.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `island-delivery`: a new requirement that app routes in an islands build load no island runtime.

## Impact

- **Core:** `src/islands.ts` (new entry), `src/index.ts`, `rollup.config.ts`, `package.json` exports; the two island specs import from the new entry.
- **Build:** `src/islands-entry.ts` imports `hydrateIslands` from `@loom-js/core/islands`; a test in `tests/islands.test.mjs` that app routes carry no island runtime.
- **Docs:** `docs/topics/11-hydration.md` (import path, corrected numbers), `docs/content-map.md`.
- **Docs app:** a re-measure recorded in `notes.md`, and the `loom.config.ts` comment.
- **Releases:** core minor, build patch, create patch if the release-sync check asks.
