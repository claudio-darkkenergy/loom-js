# @loom-js/build

## 0.13.0

### Minor Changes

- 436fa6e: Reactive pages and shared fragments now carry a content version: a `Loom-Version` header and a `<meta name="loom-version">` tag, hashed from the resource values the render read, so an unchanged re-render keeps its version. `prerender.files` serves files rendered from content (a search index, a feed, `llms.txt`) the way reactive pages are served: checked at build, rendered and tagged by the server handler, purged with the keys they declare, and written to `outDir` in dev. The handler runs `setup` before a change source as well as before a render. `loom serve` answers `HEAD` from the cached `GET`. `AdapterContext` gains `render(path)`, which answers a path through the built handler as an anonymous first request would.

## 0.12.0

### Minor Changes

- 795d485: `defineConfig` accepts `adapter`, which turns a finished production build into a host's own output. It runs once at the end of `loom build` and `loom prerender`, and fails the build early when the host can't serve the configured `render.stitch`. The `Adapter` and `AdapterContext` types are exported for writing one.

## 0.11.1

### Patch Changes

- 74619ca: Pages with nothing interactive stay free of JS when `auto` rejects islands, and when `loom prerender` re-renders a build. Pages whose only client work is stitching holes (`render.stitch: 'client'`) now hydrate as `app`: they shipped no script, so their holes were never filled. A route pinned to `islands` in that state fails the build.

## 0.11.0

### Minor Changes

- ae898db: `render.hydrate.mode: 'auto'` now keeps islands only when they pay off. The build compares the islands build with an app-only build: island routes must load less JS, app routes no more, and the first upgrade at most `render.hydrate.upgradeBudgetKb` (new, default 20) of app JS. Otherwise every route `auto` chose islands for hydrates as `app`. The report and `server/manifest.json` give the decision and its figures. To keep islands regardless, set `mode: 'islands'` or pin routes with `hydrate.routes`.

## 0.10.1

### Patch Changes

- 1543a3c: The generated islands entry imports `hydrateIslands` from `@loom-js/core/islands`, so app-hydrated routes in an islands build no longer load the island runtime.

## 0.10.0

### Minor Changes

- 2603777: Island pages upgrade to the app on navigation. Island shells carry the app entry's URL in `window.__APP_ENTRY__` and the islands entry passes it to `hydrateIslands`; `render.hydrate.navigation: 'document'` turns this off. The report's app figure for each route now counts the route's page chunk, not the app entry alone, and app shells in an islands build keep their page chunk's script tag. Concurrent builds in one directory no longer share a temp config file.

### Patch Changes

- Updated dependencies [2603777]
  - @loom-js/esbuild-plugin-html-split@0.1.2

## 0.9.0

### Minor Changes

- 2635c63: Builds precompile component templates. Each component's `html` template is read once at build time, through `@loom-js/core/precompile`, and bundles ship without core's runtime template reader. Templates the build can't trace to a component, and malformed component syntax, fail the build with file and line; `templates: 'runtime'` keeps the reader for apps that need it.

## 0.8.1

### Patch Changes

- 5fbc88d: Component names and source keys no longer ship to the browser. A production build now runs a second esbuild build with the same options and entries, annotated, and keeps only its prerender bundle; the client build is left unannotated, so its chunks match an unannotated build exactly and css-module class names still match the prerendered markup. With devtools on, client modules are named and their activities labeled as before, but they never carry source keys. The second build adds about 90 ms on the docs app.

## 0.8.0

### Minor Changes

- 0ab6f01: Hydrate only the interactive parts of a page. New `render.hydrate: { mode, routes, setup }` chooses `app` or `islands` per route: under `auto`, a route whose root isn't interactive hydrates as islands, and one with no islands ships no JS. The build generates `static/js/islands.js` in the same build, with a lazy importer per exported component; island-route shells script it instead of the app entry and dehydrate only what islands read. Every shell lists document routes in `window.__DOCUMENT_ROUTES__` for `createRoutes({ documentRoutes })`. Probes pass `{ holes, islands }` to `prerenderRoute`. The report and manifest give each route's hydration mode, islands, lifts and boot JS. Every build now names components and injects source keys; `devtools` controls only the inspector loader and activity labels.

## 0.7.0

### Minor Changes

- 8458f45: Split per-visit subtrees out of pages as holes. Production builds pass `prerenderRoute` a fourth argument, `{ holes: true }`, to forward to `renderPage`, and select each route's mode from the reads outside its holes, so a page whose only visit reads are in holes can be `static` or `reactive`. Shells are rendered anonymously, with an include marker and fallback per hole and state trimmed to the shell's own keys. The handler serves each hole at `/_loom/fragment/<private|shared>/<id><path>`: private fragments render with the visitor's request and are never shared; shared ones render anonymously and are cached and purged on their own keys. `render.stitch` writes markers for `client` (stitched by `hydrate`), `ssi` or `esi`, and `loom serve` stitches all three. The report and manifest list each route's holes and flag routes with more than eight.

## 0.6.0

### Minor Changes

- f5408bb: Pick each route's render mode from what it reads. Production builds probe every enumerated route and select `static`, `reactive` (rendered on request, cached at the CDN and purged when a resource it read changes) or `server`. A new `render: { mode, routes }` config sets modes by path pattern, including `client`. An explicit `static` or `reactive` route whose render reads the visit fails the build. Builds write `server/manifest.json`, and `server/handler.js` (a fetch handler) when any path renders on request. The prerender entry can export `changeSources`, served at `POST /_loom/changes/<source>` behind `LOOM_CHANGES_SECRET_<SOURCE>`, answering with the cache tags to purge. New `loom serve` runs a build as a reference CDN.
  
  Breaking: `prerenderRoute(url, window)` is now `prerenderRoute(url, window, request)`, and its output may carry `dependencies` (from core's `renderPage`). Output without them counts as depending on nothing, so the route stays static.

## 0.5.1

### Patch Changes

- 0a5b16d: Production shells no longer script-tag lazily imported chunks. A lazy chunk renamed by the second CSS pass was tagged in every shell, so it was fetched and evaluated on page load instead of when its `import()` ran. CSS imported only by a lazy module still ships in the entry stylesheet in both dev and production, which every shell links.
- Updated dependencies [0a5b16d]
  - @loom-js/esbuild-plugin-html-split@0.1.1

## 0.5.0

### Minor Changes

- 8d9fc73: `loom dev` now serves the files your prerender hooks generate, such as a search index or `llms.txt`. Before, only a production build wrote them, so features that depend on them were broken in dev.
  
  **Breaking:** to make that possible, `prerender.after` is renamed to `prerender.artifacts({ bundle, outDir, mode })` and now runs in every command: after the routes in a production `loom build` and `loom prerender`, in a development `loom build`, and in `loom dev`. Rename the key in your config; there is no alias.
  
  `loom dev` loads the prerender bundle and runs `setup` and `artifacts` on start, after every successful rebuild and when you type `r` + Enter. The generated files are served at their production paths. Each run uses a fresh worker, so hooks always see current code and config. `loom dev --prerender` also renders every route, so prerendered pages and hydration can be tested with live reload. In dev a failing hook logs a `[loom dev]` warning and the server keeps serving; builds still fail.
  
  `dev()` now takes `{ prerender }` and returns `refresh()` and `stop()`. Pass `configFile` to `resolveConfig` so `dev()` can reload the config for each run.

## 0.4.0

### Minor Changes

- cbc2e1a: Where devtools is available, the build also labels activities from their bindings: `const count = activity(0)` and `const open = own(() => activity(false))` are named `count` and `open` in devtools and diagnostics, at any nesting depth. An explicit `label` wins. `injectActivityLabels` is exported alongside `componentBindingsOf`.

## 0.3.0

### Minor Changes

- be2c845: Add the `prerender.meta(route, output, bundle)` hook. It returns a prerendered route's own `title` and `description`, which the tool writes into that route's `<title>`, `og:title`, `<meta name="description">` and `og:description`.

## 0.2.0

### Minor Changes

- d4cb8bd: New `devtools` config key: `'dev'` (default) | `'lazy'` | `false`. Where devtools applies to the build's mode, the tool names every top-level `component` / `defineElement` declaration after its binding and registers a lazy `@loom-js/devtools` loader ahead of the entry's imports, so devtools code loads only when `loom.devtools.enable()` runs. The default skips both when the package isn't installed; an explicit setting without it fails the build.

## 0.1.0

### Minor Changes

- c0e32de: The loom build tool. `loom build`, `loom dev` and `loom prerender` read a `loom.config.ts` (`defineConfig`, object or `({ mode }) => config`) and run the esbuild assembly, one HTML shell per route through `@loom-js/esbuild-plugin-html-split`, static copies, and a prerender phase driven by app hooks (`setup`, `routes`, `validate`, `after`) that writes rendered HTML plus dehydrated state per route. Mode decides minification, sourcemaps, route-scoped shells, two-pass CSS and `__DEV__`; `esbuild(options)` is the raw escape hatch. `build`, `dev`, `prerender`, `loadConfig`, `resolveConfig` and `createBuildOptions` are exported for scripted use.

### Patch Changes

- Updated dependencies [c0e32de]
  - @loom-js/esbuild-plugin-html-split@0.1.0
