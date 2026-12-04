# Tasks

## 0. Before starting

- [x] 0.1 Confirm `component-holes` and `lazy-chunk-delivery` have landed and start from their tree; rewrite requirements stated here as new into deltas against their archived specs (design D11) and check `openspec validate component-islands --strict` passes
- [x] 0.2 Check `SOLID-AUDIT-REPORT.md` for open violations in `packages/core/src/{component,activity,server,router,types}.ts`, `src/lib/{mount,event-replay}.ts`, `src/lib/context/life-cycles.ts`, `src/lib/templating/`, and `packages/build/src/{devtools-plugin,config,render-modes,prerender,template}.ts`; resolve any 🔴 before adding code

## 1. Core: signals and boundaries (`@loom-js/core`)

- [x] 1.1 `src/types.ts` + `src/component.ts`: `island?: boolean` on `ComponentOptions` — type test covers the option
- [x] 1.2 Record signals during a server render: plan `event`/`on` entries, `onMounted`/`onUnmounted` registration, `activity()` subscriptions; router, `lazyImport` and `resource` excluded — `tests/unit/island-signals.spec.ts` covers each signal-scenario
- [x] 1.3 `src/lib/render-dependencies.ts`: resolve boundaries (outermost, root collapse, `island` option) and lift on functions, activities, interactive children and missing source keys — `tests/unit/island-boundaries.spec.ts` covers every boundary, lift and option scenario
- [x] 1.4 `src/server.ts` + `src/boot-contract.ts`: `renderPage({ islands: true })` writes island and children comments with escaped JSON props, returns `islands` / `interactiveRoot` — server spec covers marked output, comment escaping, byte-identical default

## 2. Core: hydration and routing (`@loom-js/core`)

- [x] 2.1 `src/lib/mount.ts`: mount a context into a comment-delimited range in one replacement — spec covers element- and fragment-rooted islands
- [x] 2.2 `src/hydrate-islands.ts`: registry import, props call, per-island settle and swap under `maxWait`, adopted children, hole stitching first, failure keeps served markup with a diagnostic — `tests/unit/hydrate-islands.spec.ts` covers every island-hydration scenario, including node identity outside islands
- [x] 2.3 `src/lib/event-replay.ts`: per-range replay after each island's swap, drop outside — extend `hydrate-event-replay.spec.ts`
- [x] 2.4 `src/router.ts`: `documentRoutes` on `createRoutes`, document mode set by `hydrateIslands` — extend `route-activation.spec.ts` with the spa-routing scenarios
- [x] 2.5 Exports; `pnpm -F @loom-js/core type-check type-check-tests test-ci` green; record bundle sizes for the app entry (unchanged) and a minimal `hydrateIslands` entry
- [x] 2.6 Docs: `docs/topics/11-hydration.md` gains Islands (signals, boundaries, lifting, `island` option, document navigation); `docs/topics/08-routing.md` gains `documentRoutes`; `docs/content-map.md`; push + publish to Contentful
- [x] 2.7 Changeset: minor for `@loom-js/core`

## 3. Build: selection and delivery (`@loom-js/build`)

- [x] 3.1 `src/devtools-plugin.ts` → component annotation plugin: inject names and source keys for every exported top-level binding in every build; devtools keeps only the lazy loader registration — tests for each export shape, and that a non-exported binding gets no key
- [x] 3.2 `src/config.ts` + `resolve-config.ts`: `render.hydrate` (`mode`, `routes`, `setup`), unknown modes rejected — unit tests
- [x] 3.3 `src/render-modes.ts`: hydration selection (auto, pins, contradiction errors naming route, signal and component; unenumerated and client routes `app`) — pure-function cases for each island-delivery selection scenario
- [x] 3.4 `src/islands-entry.ts`: generate the entry (registry of lazy importers for the probed island sources, `setup` import, prime, `hydrateIslands`); `build` rebuilds with it only when the probe finds island routes, then renders again — fixture test that static-only component code is absent from every file an island page loads
- [x] 3.5 `src/prerender.ts` + `src/template.ts`: island-route shells script the islands entry, link app and route stylesheets, never tag island chunks, carry trimmed state; shells with no islands and a static root carry no scripts; every shell exposes document routes — fixture tests per scenario
- [x] 3.6 Report and manifest: hydration mode, islands, lifts, boot JS against the app entry — fixture test for the report line and manifest fields
- [x] 3.7 Fixture app: a docs-like route with two islands and static content, a shared-activity lift, a callback lift, a `Disclosure` with markup children, an interactive-root route, a fully static route, and a `setup` module
- [x] 3.8 Docs: `docs/topics/15-build-tool.md` gains Hydration modes (`render.hydrate`, islands entry, document routes, report); push + publish
- [x] 3.9 Changeset: minor for `@loom-js/build`

## 4. Docs app and integration

- [x] 4.1 `apps/loom`: pass `documentRoutes` from the shell global to `createRoutes`; run the production build and record each route's hydration mode and boot JS; pin with `render.hydrate.routes` only where the report shows no saving
- [x] 4.2 CLAUDE.md "App build patterns" and `.claude/skills/skill-config.md`: hydration modes, islands entry, annotation plugin
- [x] 4.3 `pnpm build`, `pnpm -F @loom-js/core -F @loom-js/build test-ci`, `pnpm format:check` all green
