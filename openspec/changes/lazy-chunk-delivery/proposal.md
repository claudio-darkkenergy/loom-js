# Proposal

## Why

The docs-search change worked around a bug that does not exist. It assumed a CSS module imported only by a lazily imported chunk is emitted but never linked, so `DocsSearchHost.ts` imports `search.module.css` from the entry bundle too. A reproduction (raw esbuild with `@loom-js/esbuild-plugin-html-split`, and the loom app built with the workaround stripped) shows the opposite. esbuild puts a dynamic chunk's CSS into the importing entry's stylesheet, so the rules reach `spa.css` in dev and prod alike. The `DocsSearch-*.css` file beside the lazy chunk is a duplicate that the plugin correctly leaves unlinked.

The same reproduction found a real bug next to it. In two-pass production builds (`twoPassCss: true`, which `loom build` always uses in production), the plugin classifies pass two's outputs against the dynamic-chunk set it computed from pass one (`html-split.ts:112` reads `dynamicChunkPaths`, built from pass one's outputs at `:131`). When a lazy chunk's content changes between passes, for example because the shared mangle pool renames a CSS-module class it uses, its pass-two filename is not in that set. It falls through to `common.js`, and every shell script-tags it, so the chunk is fetched and evaluated eagerly. The plugin's own rules forbid that, because some lazy modules depend on their importer running first. The loom app is unaffected today only because its lazy chunks happen to keep their hashes across passes.

Nothing tests lazy-chunk delivery, which is how both a wrong assumption and a real bug went unnoticed.

## What Changes

- Fix the plugin: classify each output set against the dynamic-chunk set computed from that same output set, in single-pass and two-pass modes.
- Specify lazy-chunk delivery. CSS imported only by a non-route lazy chunk is delivered in the entry stylesheet, linked by every shell, in dev and prod. The duplicate stylesheet the bundler writes beside the chunk is never linked. A non-route lazy chunk is never script-tagged by a shell, in either mode.
- Lock it with `node --test` cases in `@loom-js/build` over the fixture app: a lazily imported module with its own CSS module, plus one lazily imported from a route page, built in both modes. In prod, the class name the lazy JS uses must appear as a selector in the linked entry stylesheet, and no shell may reference the lazy chunk.
- Retire the docs-search workaround. Remove the side-effect `import './search.module.css'` from `DocsSearchHost.ts` and the explanatory comment from the stylesheet. Split `search.module.css` back into `DocsSearch.module.css` (palette) and `SearchTrigger.module.css` (trigger), so each component imports only its own rules.
- Document it. Add one paragraph to the `build-tool` docs topic, next to the route-CSS paragraph: only route CSS is split, and CSS reached through any other `import()` rides the entry stylesheet. Push and publish the topic. The plugin README already states the CSS rule; it gains a sentence that classification runs on the final output set in two-pass mode.
- Changesets: a patch for `@loom-js/esbuild-plugin-html-split` and a patch for `@loom-js/build`, since its production shells change.

## Capabilities

### New Capabilities

- `lazy-chunk-delivery`: how a build delivers modules that are loaded lazily and are not route pages. Their CSS goes in the entry stylesheet, linked at first paint, with the same rules in dev and production. Their JS is never script-tagged by a shell. The per-chunk duplicate stylesheet is never linked.

### Modified Capabilities

None. No existing spec states chunk classification; `app-asset-delivery` covers route CSS for the loom app only.

## Impact

- `packages/esbuild-plugin-html-split/src/html-split.ts`: the classification fix; README sentence; patch changeset.
- `packages/build/tests/`: the fixture app gains lazily imported modules and CSS modules, and `build.test.mjs` gains the dev and prod assertions. `@loom-js/build` gets a patch changeset. The in-flight `loom-devtools` change also edits `build.test.mjs` and adds fixtures (see design.md).
- `apps/loom/src/app/components/search/`: `DocsSearchHost.ts` loses the workaround import, `search.module.css` splits into two component stylesheets, and `DocsSearch.ts` and `SearchTrigger.ts` import their own.
- `docs/topics/15-build-tool.md`: one paragraph, plus the Contentful push and publish.
