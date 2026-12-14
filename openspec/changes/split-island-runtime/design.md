## Context

Core's rollup build emits `dist/index.mjs` as one module, minified by terser. esbuild splits shared code across entries by top-level statement: a statement reached from both the islands entry and the app entry goes into a shared chunk. In `dist/index.mjs`, `hydrateIslands` is one declarator in a long `const …,…` statement that also declares shared helpers. That joined statement is the suspected reason the island runtime ends up in the shared chunk (see `upgrade-on-navigation/notes.md`, 4.1).

## Goals / Non-Goals

**Goals:**

- App routes in an islands build load the same core bytes as in an app build.
- Island routes load only the core code their islands and the islands entry reach.
- Import paths, the CJS output and the single-instance guarantee for `lib/dom` state stay as they are.

**Non-Goals:**

- New package entry points (for example `@loom-js/core/islands`). They would change import paths for a packaging fix.
- Changing how the build tool chunks the app.

## Decisions

### D1: Spike first

Build the islands fixture and the docs app in `auto` against core built three ways: as today, with terser's `join_vars` (and `sequences`) off for the ES output, and with `preserveModules` for the ES output. Compare the app routes' shared core chunk and the island routes' boot JS. The smallest change that leaves app routes equal to an app build wins.

### D2: Prefer compressor options over output layout

If D1 shows the joined declarations are the cause, turn off the joining for the ES output only. That keeps one module and adds a few bytes of `const` keywords before gzip. `preserveModules` is the fallback: it gives bundlers file-level boundaries, but it changes the dist layout and the `hoistTransitiveImports` and side-effect handling would need checking again.

### D3: A test guards it

The islands fixture's build test asserts that no chunk an app route loads contains the island runtime's warning scope (`hydrateIslands`), which survives minification as a string.

## Risks / Trade-offs

- **[Risk] esbuild still groups declarators** even when statements are separate → D1's `preserveModules` arm covers it.
- **[Risk] ES output grows** slightly before compression → measure gzip in D1; the bundler re-minifies consumer builds anyway.
- **[Trade-off] Different compression settings for ES and CJS** → the CJS output keeps today's settings, so Node consumers see no change.
