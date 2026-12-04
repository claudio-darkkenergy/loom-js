# Tasks

## 1. Baseline

- [x] 1.1 Build the docs app on the current main and record, per shell, the script tags, the client chunk count and the client JS gzip, plus the count of source keys in client JS, as the comparison point. Keep the normalized HTML for the diff in 4.2.

## 2. Build: prerender-only annotation (`@loom-js/build`)

- [x] 2.1 New `src/prerender-build.ts` (D1): `bundlePrerender` runs the second build with the client's options and entries into a scratch directory and copies the prerender entry's closure (`outputClosure`, static and dynamic imports) into `outDir`; `build.ts` runs it after every production client build, the islands rebuild included.
- [x] 2.2 `src/devtools-plugin.ts`: a `sourceKeys` mode annotates every module with names and source keys; otherwise client modules are annotated only when devtools is wired, with names and activity labels and no source keys (D2). `injectComponentNames` adds source keys only when given a module path.
- [x] 2.3 `src/esbuild-options.ts`: `createBuildOptions` takes `{ sourceKeys }` and passes it to the plugin.
- [x] 2.4 `tests/build.test.mjs`: the default production build ships no names and no source keys in client JS, and the prerender closure carries both; development with devtools ships names and no source keys; development without devtools (or with `devtools: false`) annotates nothing.
- [x] 2.5 `tests/islands.test.mjs`: no client file carries a source-key annotation, the islands entry holds exactly its registry keys, other client files hold none, and islands still hydrate. Every css-module class in prerendered markup exists in the client stylesheets (fixture component with a css module, if none exists).
- [x] 2.6 Changeset: patch for `@loom-js/build`.

## 3. Docs and repo notes

- [x] 3.1 `docs/topics/15-build-tool.md`: the annotation paragraph says names and source keys go into the prerender bundle only (a second production build), and client names come only with devtools. Push and publish once the code is on main.
- [x] 3.2 CLAUDE.md ("Every build names components and injects source keys") and `.claude/skills/skill-config.md` if the plugin's conventions are listed there.

## 4. Verification

- [x] 4.1 `pnpm -F @loom-js/build test-ci`, `pnpm -F @loom-js/core test-ci`, create's suite, `pnpm build`, `pnpm format:check`, `openspec validate --strict`.
- [x] 4.2 Docs app against 1.1: zero source keys in client JS, client gzip down by about the 1.9 KB annotation cost, scripts per shell and chunk count equal or fewer, and HTML identical after hash normalization (hole and island ids included, per D3). Record the numbers and the prerender bundle size in `notes.md`.
