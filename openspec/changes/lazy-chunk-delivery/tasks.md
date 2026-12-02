## 1. Fixture and failing tests (build)

- [x] 1.1 Check `SOLID-AUDIT-REPORT.md` for open violations in `packages/esbuild-plugin-html-split/src/html-split.ts` and the `packages/build` test files; resolve any 🔴 first
- [x] 1.2 Extend `packages/build/tests/fixtures/app`: a lazily imported `src/lazy/Widget.ts` that applies a class from `widget.module.css` (imported by nothing else), loaded by `import()` from the app; and a module lazily imported from a route page module, with its own CSS module
- [x] 1.3 In `packages/build/tests/build.test.mjs`, add dev and prod cases: the entry stylesheet contains each lazy CSS module's rules (prod: the exact class string read from the lazy JS chunk appears as a selector in the linked entry stylesheet); no shell links a lazy chunk's own `.css`; the manifest lists none; no shell has a `script` tag for either lazy chunk; the lazy chunk file exists. Run `pnpm -F @loom-js/build test-ci` and confirm the prod script-tag case fails before the fix

## 2. Plugin fix

- [x] 2.1 In `packages/esbuild-plugin-html-split/src/html-split.ts`, classify dynamic JS against the set computed from the classified output set (`dynamicChunks` in `classify`), not pass one's `dynamicChunkPaths`; keep `analyzeRouteCss` on pass one's set. `pnpm -F @loom-js/build test-ci` green, and `pnpm -F @loom-js/esbuild-plugin-html-split type-check`
- [x] 2.2 README: one sentence under chunk classification that two-pass mode classifies pass two's outputs; patch changesets for `@loom-js/esbuild-plugin-html-split` and `@loom-js/build`

## 3. Retire the docs-search workaround (loom app)

- [x] 3.1 Remove `import './search.module.css'` from `apps/loom/src/app/components/search/DocsSearchHost.ts`; split `search.module.css` into `SearchTrigger.module.css` (`.trigger`) and `DocsSearch.module.css` (palette rules), dropping the workaround comment; point `SearchTrigger.ts` and `DocsSearch.ts` at their own. `pnpm -F @loom-js/loom type-check`
- [x] 3.2 Isolated prod build (`LOOM_BUILD_DIR`): the palette's `block-size: min(32rem, 90vh)` rule is in `static/js/spa.css`; no shell references `DocsSearch-*.js` or `DocsSearch-*.css`; each shell still preloads only its own route chunk. Dev smoke: open the palette and confirm it is styled

## 4. Docs and hygiene

- [ ] 4.1 `docs/topics/15-build-tool.md`: after the route-CSS paragraph, say that only route CSS is split and CSS reached through any other `import()` rides the entry stylesheet, present at first paint; push with `docs/contentful-sync/` and publish the entry
- [x] 4.2 Update `.claude/skills/skill-config.md` if it lists the build fixture or test layout
- [x] 4.3 `pnpm format:check`; `pnpm -F @loom-js/build -F @loom-js/loom test-ci`; type-check the plugin, build and loom; pause for IDE diff review before commit
