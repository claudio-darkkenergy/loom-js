# Tasks

## 1. Spike: build constant folding

- [x] 1.1 In a scratch build, gate a core module behind the D4 `typeof` guard. Confirm esbuild with `define: { __LOOM_PRECOMPILED_TEMPLATES__: 'true' }` drops it from a bundle that imports core's dist, and that an undefined constant keeps it. Record the result in `notes.md`, and switch to the `globalThis` fallback if folding fails.

## 2. Core: precompiled path

- [x] 2.1 Add `precompileTemplate(chunks)`, which returns the string-stage output (collapsed statics, attribute slots, table scope, fragment-region flag, component-tag descriptor tree). Expose it from a new `@loom-js/core/precompile` entry: rollup input, package `exports`, consolidated `.d.ts`. Verify with `pnpm -F @loom-js/core build-package` and `type-check`.
- [x] 2.2 Add the runtime helper that turns a precompiled constant into its cache entry, inflating descriptors through `makeComponentGetter` and `makeChildrenComponent`. Teach `htmlParser` to accept either form, keyed on object identity. Verify that existing core specs pass (`test-ci`, `type-check-tests`).
- [x] 2.3 Gate the string stages behind the build constant. A runtime-form template reaching a build without the stages throws a named error. Verify with a spec that runs a core bundle with the constant set to `true`.
- [x] 2.4 Add the parity spec (D8): every template fixture, runtime vs. precompiled, comparing markup, root form, plan and values, plus both hydration directions. Verify with `pnpm -F @loom-js/core test-ci`.
- [x] 2.5 Update `docs/content-map.md` for the new core modules, file-audit `SOLID-AUDIT-REPORT.md`, and name the spec that covers each new module. Add a core minor changeset.
- [x] 2.6 Move the template rewriter into `@loom-js/core/precompile` as `rewriteTemplates`, with the parser passed in (D9). Precompile core's own templates in its rollup build with rollup's parser. Verify that core's dist carries no runtime-form component template, the rewriter specs pass on rollup's parser (`tests/server/rewrite-templates.test.mjs`), and `test-ci` passes.

## 3. Build: transform and config

- [x] 3.1 Add `acorn` to `@loom-js/build`, plus the templates stage (D5): TypeScript to JS with its map, parse with acorn, and rewrite through core's `rewriteTemplates`. Run it with the devtools stage in one source plugin. Verify that errors from TypeScript modules report the original line, and that `pnpm -F @loom-js/build test-ci` passes.
- [x] 3.2 Wire the transform and the define into dev, production, prerender and server bundles, with a content-hash cache. Verify with fixture-app tests: no scanner text in client chunks, a dependency's templates precompiled, and prerender output byte-identical to before.
- [x] 3.3 Add the `templates: 'precompile' | 'runtime'` config key (default `'precompile'`) and the D6 errors for malformed templates and unmatched candidates, with file and line. Verify with fixture tests for each error and for `'runtime'` keeping the stages.
- [x] 3.4 Document precompilation and `templates` in `docs/topics/15-build-tool.md`, and update the build-tool section of `CLAUDE.md`. Add a build minor changeset.

## 4. Integration and measurement

- [x] 4.1 Run the full `pnpm build` (docs app, sandbox, examples, Pink Storybook) and `pnpm turbo run test-ci --filter=@loom-js/create`, then fix any unmatched templates the builds report.
- [x] 4.2 Measure the islands floor (standalone fixture) and the docs app's boot JS, before and after, gzip -9. Record them in `notes.md`, and update the core-floor limitation in `docs/topics/11-hydration.md` with the new numbers.
- [x] 4.3 Browser smoke test on the production docs build: navigation, search, code blocks and benchmarks render with no console errors. Then `format:check` and `openspec validate precompile-templates --strict`.
