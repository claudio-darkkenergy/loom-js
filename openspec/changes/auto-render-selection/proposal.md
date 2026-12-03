# Proposal

## Why

`loom build` has one way to render a page: every route `prerender.routes` returns is rendered once at build time and served as a static file until the next deploy, and everything else gets the empty SPA shell. A page that depends on the visit (a locale header, a session cookie, a query string) can't be prerendered correctly. A page whose content changes between deploys is stale until a full rebuild, which is why the docs app rebuilds the whole site on every Contentful publish. The archived `server-first-loom-app` change left an ISR seam for this and named rebuild-on-publish not scaling as the cue to pick it up.

The usual answer is a per-route mode picked by hand plus a regeneration timer. Both are guesses: nothing checks that the mode matches what the page reads, and a timer either re-renders for nothing or serves stale content. Loom already sees what a render reads. Server renders go through one render path, and data goes through `resource(key, …)`. If the build records those reads, a route's render mode follows from what it depends on, and a content change can re-render exactly the pages that read the changed data. A page becomes a reactive effect of its data, the same model loom uses in the browser, extended to the CDN.

## What Changes

- **Core: `visit()`.** New accessor for visit-scoped reads: `path`, `searchParams`, `header(name)`, `cookie(name)`. On a server render it reads the `Request` passed to the render; in the browser it reads `location` and `document.cookie`, and `header()` returns `undefined`.
- **Core: dependency recording.** During a server render, core records every `visit()` read (except `path`), every `searchParams` read from a route value, and every `resource(key, …)` call, hit or miss, each with the component that made it. Values are never recorded.
- **Core: `renderPage`.** `@loom-js/core/server` gains `renderPage(app, { window, url, request, maxWait })`, resolving `{ html, state, dependencies }`. `renderToString` also accepts `request`.
- **Build: four render modes.** `static`: rendered at build and served as a file until the next deploy (today's behavior). `reactive`: rendered on request without the visitor's headers or cookies, cached at the CDN under one tag per resource key it read, and purged when those keys change. `server`: rendered on every request, never shared. `client`: shell only.
- **Build: automatic selection.** New top-level `render: { mode, routes }` config. `mode` defaults to `'auto'`: each enumerated route is rendered once (the probe). If it read the visit it becomes `server`. If it read resources and the app has at least one content source it becomes `reactive`. Otherwise it is `static`. `render.routes` maps path patterns to explicit modes. An explicit `static` or `reactive` route whose probe read the visit fails the build, naming the read and the component. Unenumerated paths follow a matching rule, or stay `client` (today's fallback).
- **Change-driven invalidation, no timers.** The prerender entry may export `changeSources`, a map of named content sources (`{ contentful, shopify }`), each mapping its own events (for example a CMS webhook) to the resource keys they changed. The emitted handler serves each at `POST /_loom/changes/<source>`, gated by that source's own bearer token (`LOOM_CHANGES_SECRET_<SOURCE>`), and answers with the cache tags and known routes to purge. Sources converge on keys, so a page reading data from two sources is purged by either. Reactive responses carry `Cache-Tag` headers derived from the keys their own render read. There is no `revalidate`: a source with no change events stays deploy-grained `static`.
- **Build: report and manifest.** One line per route (`route → mode (reason)`), and `server/manifest.json` with each route's mode, whether it was chosen or explicit, and its dependencies.
- **Build: server output.** When any route or rule is `server` or `reactive`, the build emits `server/handler.js`, a fetch-shaped handler (`export default { fetch(request) }`). New `loom serve` runs a build locally and acts as a reference CDN: it serves files, caches reactive responses by tag, and purges them on `/_loom/changes`, so the whole loop is testable without a host.
- **BREAKING** (`@loom-js/build`, pre-1.0 minor): `prerenderRoute(url, window)` becomes `prerenderRoute(url, window, request)` and its output gains `dependencies`. A bundle that omits it is treated as depending on nothing. No alias.
- Out of scope: platform adapters (Vercel Build Output API, Cloudflare, Fastly, Netlify) translate the handler, manifest, `Cache-Tag` and the changes response into host routing and purge calls. Component-level render splits are a follow-up on the same dependency data.
- Docs: `build-tool` topic gains Render modes and Content changes sections; `server-rendering` documents `visit()` and `renderPage`. Pushed and published to Contentful.

## Capabilities

### New Capabilities

- `render-dependencies`: the `visit()` accessor on server and browser, what a server render records (visit reads and resource keys, per component, never values), and `renderPage`'s output.
- `render-mode-selection`: the four render modes, the `render` config, automatic selection, explicit overrides and the contradictions that fail the build, the report and `server/manifest.json`.
- `change-driven-invalidation`: how reactive responses are tagged, named content sources (`changeSources`), the per-source `/_loom/changes/<source>` endpoints and their secrets, and the purge contract adapters consume.
- `build-tool-server-output`: the emitted fetch handler, which paths it owns, the `Cache-Control` each mode sets, and `loom serve` as a reference CDN.

### Modified Capabilities

- `build-tool-prerender`: the prerender phase probes each route, writes public HTML only for `static` routes, and `prerenderRoute` receives a request and returns `dependencies`.

## Impact

- `packages/core`: new `src/visit.ts`, `src/lib/render-dependencies.ts` (per-window recorder), `src/resource.ts` (records keys during a server render), `src/router.ts` (records `searchParams` reads), `src/server.ts` (`request` option, `renderPage`), exports. Minor changeset.
- `packages/build`: `src/config.ts`, new `src/render-modes.ts`, `src/prerender.ts`, new `src/server-handler.ts`, new `src/serve.ts`, `src/cli.ts`, tests and fixture app. Minor changeset (breaking bundle contract).
- `apps/loom`: `prerender.entry.ts` switches to `renderPage`. It exports no `changeSources` yet, so every route selects `static` and the deploy is unchanged. Adopting `reactive` docs (`/docs/*` reactive, Contentful webhook → `changeSources.contentful`) waits for the Vercel adapter.
- Overlaps with in-flight `loom-dev-parity` in `packages/build/src/{prerender,config,cli}.ts`, `tests/build.test.mjs` and the `build-tool-prerender` spec. That change lands first; this one rebases onto its phase split.
- Overlaps with in-flight `create-loom-cli-utility`: its prerender template writes `prerenderRoute(url, window)` over `renderToString` + `dehydrate`. Whichever change lands second moves the template to `renderPage` and the three-argument signature; create's scaffold test catches a miss. The adapter and content-source plugins from the follow-up changes become create layers (`--adapter`, `--source`) that end by pointing at `loom setup changes`.
- Docs: `docs/topics/10-server-rendering.md`, `docs/topics/15-build-tool.md`; CLAUDE.md "App build patterns" and `.claude/skills/skill-config.md`.
