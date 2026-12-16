## Context

Core ships `dist/index.mjs` as the browser entry, a barrel that re-exports every public module. The spike (`notes.md`, 1.1) found that esbuild treats every module a barrel re-exports as reached from each entry that imports the barrel, whether or not that entry uses it. The app entry imports `@loom-js/core`, so it reaches `hydrateIslands` and the upgrade, and esbuild puts them in the chunk both entries share.

## Goals / Non-Goals

**Goals:**

- App routes in an islands build load no island runtime.
- The CJS output and the single-instance guarantee for shared core state stay as they are.

**Non-Goals:**

- Removing the import/export glue between the chunks app and island pages share. That comes from how the app's own modules split, not from core.
- Keeping app-only core code off island pages. Islands import components from the same barrel, so the same reachability rule applies; it would need a different split of the public API.

## Decisions

### D1: The spike decides

Three core builds were compared on the islands fixture: as shipped, with terser's declaration joining off, and with the ES output as one module per file. None removed the island runtime from the app route, because the barrel still re-exports it. Moving `hydrateIslands` out of the barrel did.

### D2: A separate `@loom-js/core/islands` entry

`hydrateIslands` and its exported types move to `src/islands.ts`, built as another entry of the same rollup config, so shared state modules stay one instance across entries. The main entry stops re-exporting it. The generated islands entry imports it from `@loom-js/core/islands`. This is a breaking change for apps that call `hydrateIslands` directly; core is pre-1.0 and has no aliases, so it ships as a minor.

### D3: A test guards it

The islands fixture's build test follows each shell's scripts and their static imports, and asserts that an island route's closure contains the island runtime's warning scope (`hydrateIslands`, a string that survives minification) and the app route's doesn't.

## Risks / Trade-offs

- **[Risk] A later re-export brings the runtime back into the barrel** → D3 fails the build tests.
- **[Trade-off] One more import path to know** → only apps that boot islands without `loom build` use it, and the hydration topic documents it.
