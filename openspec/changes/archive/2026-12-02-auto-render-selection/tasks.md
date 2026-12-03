# Tasks

## 0. Before starting

- [x] 0.1 Confirm `loom-dev-parity` has landed and start from its tree (design D11); rewrite `specs/build-tool-prerender/spec.md` against its replacement requirement and check `openspec validate auto-render-selection --strict` passes
- [x] 0.2 Check `SOLID-AUDIT-REPORT.md` for open violations in `packages/core/src/{server,router,resource,index}.ts` and `packages/build/src/{prerender,config,cli}.ts`; resolve any 🔴 before adding code

## 1. Core: `visit()` and dependency recording (`@loom-js/core`)

- [x] 1.1 `src/lib/render-dependencies.ts`: per-window recorder of visit and resource dependencies with component names, deduplicated, absent in the browser — `tests/unit/render-dependencies.spec.ts` covers isolation across two windows
- [x] 1.2 `src/visit.ts`: `visit()` with `path`, `searchParams`, `header`, `cookie`; server reads the registered `Request`, browser reads `location` / `document.cookie`; records all but `path` — spec covers the three accessor scenarios and path-not-recorded
- [x] 1.3 Attribute reads to the current component's display name inside renders and activity transforms — spec asserts attribution from a transform read
- [x] 1.4 `src/resource.ts`: record the key on every call during a server render (fetch, in-flight, cached, primed) — extend `resource.spec.ts` with the primed-key scenario
- [x] 1.5 `src/router.ts`: `RouteValue.searchParams` records `search` during a server render — extend `route-search-params.spec.ts`
- [x] 1.6 `src/server.ts`: `request` option on both render entries; `renderPage(app, options)` → `{ html, state, dependencies }` — server spec proves equivalence with the separate calls and the cookie-not-dehydrated scenario
- [x] 1.7 Exports; `pnpm -F @loom-js/core type-check type-check-tests test-ci` green; record the browser bundle delta (target: `visit` tree-shaken when unused, recorder checks free in the browser)
- [x] 1.8 Docs: `docs/topics/10-server-rendering.md` gains `visit()` and `renderPage` (what's recorded, values stay server-side, derive client values through `resource`); `docs/content-map.md`; push + publish to Contentful
- [x] 1.9 Changeset: minor for `@loom-js/core`

## 2. Build: render config and selection (`@loom-js/build`)

- [x] 2.1 `src/config.ts`: `render: { mode, routes }`, `prerenderRoute(url, window, request)`, `PrerenderOutput.dependencies?`, `changeSources?` on the bundle type; `resolve-config.ts` rejects unknown modes; the prerender phase rejects invalid source names after loading the bundle — unit tests for the invalid-rule and invalid-source-name scenarios
- [x] 2.2 `src/render-modes.ts`: pattern matching (exact, `/*`, longest wins) and selection (auto rules, overrides, contradiction errors naming route + read + component) — pure-function `node --test` cases for every render-mode-selection scenario
- [x] 2.3 `src/prerender.ts`: probe each enumerated non-client route, select, validate, write public HTML only for static; report line per route, flagging reactive routes with no resource keys — fixture tests: static, request-rendered-not-written, client-never-rendered, explicit-static-fails, output-without-dependencies
- [x] 2.4 Write `server/manifest.json` (routes and patterns, mode, source, dependencies) — tests for the manifest and all-static scenarios
- [x] 2.5 Fixture app (`tests/fixtures/app`): routes reading a cookie in a named component, a header, and two resource keys; prerender entry uses `renderPage` and exports two `changeSources` that report one shared key
- [x] 2.6 Docs: `docs/topics/15-build-tool.md` Render modes section (four modes, `render` config, auto rules, report, manifest); push + publish to Contentful

## 3. Build: handler, invalidation, `loom serve` (`@loom-js/build`)

- [x] 3.1 `src/server-handler.ts`: generate and bundle `server/handler.js` (linkedom included) only when a server/reactive route or rule exists; `setup` once per cold start — tests: no handler for all-static, per-request render via `fetch(new Request(...))`
- [x] 3.2 Path ownership and headers: server/reactive paths and `/_loom/changes/<source>` only (404 otherwise); `no-store` for server, `public, max-age=0, s-maxage=31536000` + `Cache-Tag` for reactive; 500 + `no-store` on failure; reactive renders get an anonymous request, and a visit read recorded during one serves `no-store` and logs — tests per build-tool-server-output scenario
- [x] 3.3 Tags: deterministic header-safe key hashes, build tag, namespace collapse above 64 keys — `node --test` cases for the change-driven-invalidation tag scenarios
- [x] 3.4 `/_loom/changes/<source>`: per-source `LOOM_CHANGES_SECRET_<SOURCE>`; 404 for unknown source or unset secret, 401 on a bad or other source's bearer before app code, 200 `{ source, keys, tags, routes }`, 500 when the function throws — tests for each change-driven-invalidation scenario
- [x] 3.5 `src/serve.ts` + `src/cli.ts`: `loom serve` (files → handler → shell), in-memory tag cache for reactive responses, purge on authorized changes; export `serve` — HTTP test: change to `page:a` re-renders `/docs/a`, `/docs/b` stays cached; mixed-modes scenario
- [x] 3.6 Record the handler's size and cold import time in the change's notes
- [x] 3.7 Docs: `build-tool` topic gains Content changes (`changeSources`, per-source endpoints and secrets, purge contract, adapters) and `serve` in the CLI table; push + publish
- [x] 3.8 Changeset: minor for `@loom-js/build` (breaking `prerenderRoute` contract)

## 4. Docs app (`apps/loom`)

- [x] 4.1 `src/app/prerender.entry.ts`: `prerenderRoute` calls `renderPage`; `pnpm -F @loom-js/loom type-check test-ci` green
- [x] 4.2 Production build: report shows every route `static (auto)`, no `server/handler.js`, every `index.html` byte-identical to a pre-change build (diff two `--outDir` builds)

## 5. Repo notes and integration

- [x] 5.1 CLAUDE.md "App build patterns" and `.claude/skills/skill-config.md`: render-mode step, manifest, handler, `loom serve`
- [x] 5.2 `pnpm build`, `pnpm -F @loom-js/core -F @loom-js/build test-ci`, `pnpm format:check` all green
