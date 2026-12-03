# Notes — auto-render-selection

## Core bundle (task 1.7)

A minimal app using `component`, `init`, `activity`, `resource` and `createRoutes`, bundled with esbuild (minify, gzip -9):

| Source             | gzip     |
| ------------------ | -------- |
| before this change | 17,208 B |
| after this change  | 17,347 B |

+139 B for an app that never calls `visit()`. It covers the current-reader slot (set around component renders, life-cycle handlers, effect re-renders and transform dispatch) and the one-check `recordRead`. Name resolution and dedupe run only in `stopRecording`, which the browser bundle tree-shakes. `visit()` itself is tree-shaken when unused.

## Server handler (task 3.6)

`server/handler.js` for `tests/fixtures/render-app` (linkedom, core, the prerender bundle, the config's hooks, shells and manifest, minified):

- 333,483 B on disk, 121,359 B gzip -9. Most of it is linkedom.
- Cold `import()` in Node 24: 11–13 ms over three runs (M-series laptop).

## Deviations from tasks

- Fixture (2.5): the render-mode scenarios use a separate fixture, `tests/fixtures/render-app`. Exporting `changeSources` from `tests/fixtures/app` would flip its resource-reading routes to reactive and invalidate every existing production-build assertion.
- Core specs (1.4, 1.5): the primed-key scenario lives in `tests/unit/render-dependencies.spec.ts` with the other recording scenarios, and the route `searchParams` scenario in `tests/server/render-dependencies.test.mjs`. The router singleton makes a server render of a routed app unsafe in the browser lane.

## Docs app (task 4.2)

`apps/loom` production build after this change: every route `static (auto)`, no `server/handler.js`, `server/manifest.json` added. Compared against a build of the pre-change tree (a worktree at `f65a8be`, same Contentful content and bench results): all 29 HTML files are identical once content-hashed chunk names are normalized (`-[A-Z0-9]{8}.js` / `.css`). The hashes differ only because core's JS changed.
