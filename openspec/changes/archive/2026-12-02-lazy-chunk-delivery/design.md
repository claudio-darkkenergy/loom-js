# Design — lazy-chunk-delivery

## Context

```
pass 1 (esbuild)                 pass 2 (twoPassCss, prod)               shells
────────────────                 ─────────────────────────               ──────
outputs₁ ──► dynamicChunkPaths₁ ─┐
                                 ├─► classify(outputs₂)  ── Palette-NEW.js ∉ set₁ ──► common.js ──► <script defer>  ✗
             outputs₂ ───────────┘   (html-split.ts:112)
```

- esbuild does not split CSS by dynamic chunk. With `splitting: true`, the entry's `cssBundle` contains the CSS of every module the entry reaches, `import()` targets included. Each dynamic chunk also gets its own `cssBundle` holding the same rules. The plugin drops those (`html-split.ts:56-61, 103`), and the README states the rule.
- Route CSS is the only CSS the plugin splits out (`route-css.ts` `analyzeRouteCss`). A CSS input is route-owned only when every importer lives in a route page chunk's own inputs. A lazy module imported from a route page is a separate chunk, so its CSS stays shared in the entry stylesheet.
- Evidence (scratch builds with esbuild 0.28.2 and the plugin's published dist):
    - raw app with a lazy `Palette` and a CSS module only it imports: `spa.css` holds the rule in dev and prod. `Palette-*.css` is emitted and linked by no shell.
    - same app with a lazy module under the `/` route page: the rule is in `spa.css` in both modes.
    - loom app with the `DocsSearchHost.ts` import stripped and the palette pointed at a CSS module only it imports: the rule is in `spa.css` in dev and prod.
    - prod run of the raw app: the shell carries `<script defer src="/Palette-2AF3YPIK.js">`. Pass one named the chunk `Palette-AZETTG6P.js`. Patching line 112 to use the set computed from the classified outputs removes the tag on every run.
- The loom template (`packages/build/src/template.ts`) script-tags every `common.js` entry that no route scope owns, so a misclassified non-route lazy chunk is tagged in every shell. A misclassified route page chunk is masked there by the scope filter, but the plugin's default template tags it in every shell.
- The in-flight `loom-devtools` change has uncommitted edits to `packages/build/tests/build.test.mjs` (+178 lines) and adds `packages/build/tests/fixtures/fake-devtools/`. It does not touch `html-split.ts`, `route-css.ts` or the fixture app's `src/`.

## Goals / Non-Goals

**Goals:**

- Shell classification is a function of the final output set alone.
- The lazy-CSS behavior esbuild already provides is specified and tested, so the next reader doesn't guess.
- The docs-search workaround goes away in the same change.

**Non-Goals:**

- On-demand CSS for lazy chunks: linking a chunk's stylesheet when its `import()` runs, the way routes load theirs. See D2.
- Deleting the unlinked duplicate stylesheets from the output. They cost deploy bytes, never page bytes. Raw-esbuild users may reference them in a custom template.
- Any change to route CSS ownership or the route-assets manifest.

## Decisions

### D1 — Classify against the classified output set

`classify(from)` already computes `dynamicChunks` from `from` (line 71) for the CSS check. The JS check at line 112 uses the outer `dynamicChunkPaths`, which comes from pass one. Use `dynamicChunks` for both checks, so single-pass (where both sets are equal) is unchanged and two-pass reads pass two's edges. `analyzeRouteCss` keeps pass one's set. It plans pass two from pass one's outputs, which is correct.

_Alternative:_ make pass-two chunk names match pass one (a fixed `chunkNames` or hash). Rejected: hashes must follow content for immutable caching, and it would still leave classification depending on a set from another build.

### D2 — Lazy CSS stays in the entry stylesheet

The rules ship with the entry, so they are present at first paint, prerendered markup from a lazy module is styled before hydration, and a lazy component mounts without a stylesheet round trip. The cost is bytes on every page. The docs palette adds about 325 bytes minified, and all lazy CSS together is small next to the route bundles.

_Alternative:_ load a lazy chunk's stylesheet when its `import()` runs (inject a `link` and gate the render, as `loadRouteAssets` does for routes). Rejected for now: it needs a runtime hook in core's lazy import or a bundler-injected loader, the class-name pool must still match across passes, and prerendered lazy content would flash unstyled until the link loads. Revisit only if measured lazy-CSS bytes in the entry stylesheet become significant. Recommendation: no.

### D3 — Tests live in `@loom-js/build`, over the fixture app

The plugin has no test suite. `@loom-js/build`'s `node --test` suite already builds the fixture app in both modes, so the cases go there. They assert on the emitted files: the entry stylesheet's rules, the class string in the lazy JS, each shell's `script` and `link` tags, and the manifest. The fixture gains:

- `src/lazy/Widget.ts` with `widget.module.css`, imported only by `Widget.ts`, and loaded by `import()` from the app.
- a lazy module imported from a route page module, with its own CSS module.

The prod case only exercises the bug if pass two renames the lazy chunk. A CSS-module class used in the lazy JS did this on every reproduction run. Task 1.3 runs the case before the fix and requires it to fail, which proves the fixture triggers the rename. A unit test over hand-built metafiles would pin the rename without depending on hashes. It would need the plugin to get its own test runner, so it stays optional.

### D4 — Retire the workaround and split the stylesheet back

`search.module.css` merged the trigger's and palette's rules only so the host could import them from the entry. With the workaround gone, each component owns its stylesheet: `SearchTrigger.module.css` (`.trigger`) and `DocsSearch.module.css` (`.palette`, `.resultsRegion`, `.results`, `.active`, `.snippet`, `.status`). The palette's rules still reach `spa.css`, through esbuild, per the new spec.

## Risks / Trade-offs

- [The fix changes which chunks prod shells tag] → that is the intent: only entry and route chunks, as the template rules already say. The prod assertions plus the loom app's isolated build check confirm no shell loses a route-chunk preload.
- [A future esbuild release splits CSS per dynamic chunk] → the dev and prod tests fail on the missing entry rule, which is the signal to revisit D2. The plugin would then need to treat a lazy chunk's `cssBundle` as real.
- [File overlap with `loom-devtools`: `packages/build/tests/build.test.mjs`] → land whichever change is ready first. The other rebases its added `describe` blocks; the edits are additive in both.

## Migration Plan

Patch releases of `@loom-js/esbuild-plugin-html-split` and `@loom-js/build`. No config or API change. Rollback is `git revert`.
