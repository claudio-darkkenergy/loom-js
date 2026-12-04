# Design — component-islands

## Context

```
today         every route ──► app entry ──► hydrate(App) ──► render all off-DOM ──► one swap of #loom-app

this change   probe (islands: true) ──► signals per instance ──► boundaries ──► lift until props serialize
                                                                    │
              root interactive? ── yes ──► app hydration (today)    │
                               └── no ───► islands entry ──► hydrateIslands ──► per island: import ► render ► settle ► swap range
                                                                               outside islands: served markup, no JS
```

- `hydrate` already renders off-DOM and swaps once (`src/hydrate.ts`). It never reconciles against server DOM, so a smaller swap is the same operation on a range.
- Template plans classify every dynamic path once per template, including `event` and `on` kinds (`src/lib/templating/compile-plan.ts`). Interactivity from events is known per template, not per render.
- `defineElement` already builds props from `$` attributes and light-DOM `children` (`src/lib/templating/register-custom-element.ts`), so serialized props and adopted children have a precedent.
- The devtools build plugin finds every top-level `component(` / `defineElement(` binding per module (`packages/build/src/devtools-plugin.ts`). That's where component → module mapping can come from.
- Route assets reach the router through a shell global the app passes to `createRoutes` (`window.__ROUTE_ASSETS__`). Document routes follow the same path.
- `component-holes` adds per-instance attribution, boundary comments and stitching in `hydrate`. Islands reuse all three.

## Goals / Non-Goals

**Goals:**

- A page ships JS only for the subtrees that do something in the browser, with no annotations in the common case.
- The worst case is today: an interactive root hydrates the whole app, exactly as now.
- Inference never produces a broken island: anything that can't cross into the browser lifts the boundary until it can.
- Navigation stays correct: the router never client-renders a page whose code it doesn't have.

**Non-Goals:**

- Deferred strategies (on visible, on idle, on interaction). Every island hydrates on load; a strategy option can come later on the same boundaries.
- HTML-over-the-wire navigation (fetch the next page, swap the route region). Island pages navigate by document load, which is fast for cached pages.
- Islands on unenumerated paths. They have no probe, so they hydrate as the whole app.
- Partial component code within an island. An island ships its whole subtree.

## Decisions

### D1 — Signals come from what the instance does in the browser

An event binding, `onMounted` / `onUnmounted`, or a subscription to an activity something else can update means the instance changes or responds after load. `onCreated` and `onRendered` aren't signals, because they also run on the server and don't imply browser behavior. Router activities, `lazyImport` and `resource` reads aren't signals, because on an island page they can't change without a document load, and a resource is primed once. That rule is what stops every routed layout from collapsing into one island.

An activity the instance owns (created through `own()`) isn't a signal either. Only that instance's code can update it: from an event handler or `onMounted`, which are signals already, or from `onCreated` or the render, which run once at load. This is loom's data path (`own(() => activity(transform))` over a `resource`), so without the rule every component that renders data would be interactive. A module-scope activity is a signal, because a timer or another island can update it. An owned activity passed to a child is a prop that can't serialize, so it lifts the boundary to the owner (D3).

_Alternative:_ count every activity subscription. Rejected: every layout renders through `routeEffect` and every data component through its own activity, so every page would collapse to the whole app.

### D2 — Outermost interactive instance, like holes

The same boundary rule as `component-holes` D1: one island per outermost interactive instance, everything under it inside. Nested islands would need two-level hydration ordering for no gain, since the outer island ships the inner one's code anyway.

### D3 — Lift instead of fail

A function or activity prop means the parent and child share behavior, so they belong in one island. Lifting until props serialize turns "this can't cross" into "these belong together", and it's always safe: the worst case is the root, which is today's behavior. The report names each lift, so a surprising collapse is visible.

_Alternative:_ fail the build on an unserializable prop. Rejected: inference would break builds for ordinary composition (a parent passing a handler).

### D4 — Ranges are comment-delimited, props ride the opening comment

Comments add no element, so CSS and layout are unchanged (as with holes). Props are JSON in the opening comment, escaped so it can't close early, which keeps an island self-contained when it arrives in a hole fragment. Children placements get their own comment pair so the client can adopt the served nodes.

### D5 — Each island settles and swaps alone

A slow island shouldn't hold a fast one. Each island gets its own off-DOM render and bounded settle wait, then its range is replaced in one operation. Event replay captures once on the root and dispatches after the swap of the island whose range held the target.

### D6 — Island pages navigate by document, and the build tells the router which pages are island pages

An island page has no route table and no layout code, so it can't client-render a route. `hydrateIslands` puts the router in document mode, and any `route()` call loads a document. An app-hydrated page could client-render an island route, but then it would hydrate everything for a page the build decided needs almost nothing. So the build lists island routes and `server` routes (which read input the browser doesn't have) as document routes, and the router lets those links navigate natively. This is the "server routing first, client routing where possible" rule, made concrete per route.

### D7 — Source keys, always injected

The probe knows a component by its template function, and the islands entry needs a module and an export. The annotation plugin, generalized from the devtools plugin, injects `module#export` for every exported top-level binding in every build. A component with no key (unexported or inline) can't be imported on its own, so its boundary lifts (D3).

### D8 — One islands entry, built only when the probe finds islands

A single generated entry keeps the shell contract simple: one script for every island route, plus lazy chunks loaded only for the islands on the page. Static components never enter the client graph, because nothing the entry imports reaches them. Island chunks are lazy chunks: their CSS already rides the entry stylesheet and they're never script-tagged, which is exactly the contract `lazy-chunk-delivery` fixes and tests. The island-route shell links the app's stylesheets, so static components keep their styles.

The probe runs the prerender bundle, which is an entry of the client build, so island sources are only known after that build. The build therefore bundles and probes without an islands entry first. If no route hydrates as islands, that output is final and identical to a build without this feature. If some do, it rebuilds with an entry whose registry holds a lazy importer for exactly the components the probes found as islands, and renders the routes again against the new build, so markup, css-module names and the core instance all come from one build. `setup` and the route renders run twice for an app with islands; `artifacts` runs once.

_Rejected during apply:_ a registry from a static scan of every exported component, built in one pass. Every component module became a dynamic-import target, and on the docs app, which has no island routes, `/docs/routing` went from 13 to 36 module scripts and app JS from 164 KB to 191 KB. Apps that gain nothing from islands paid for them.

_Trade-off:_ island routes rendered on request (reactive, server) can produce an island the build-time probes never saw. Its source has no importer, so it keeps its served markup and logs a warning.

### D9 — `setup` for boot side effects

An app's own entry (`bootstrap.ts`) may configure core, register devtools or start analytics, and island routes don't run it. `render.hydrate.setup` names a module the islands entry imports first. It's explicit because the build can't tell which parts of an app entry are boot side effects and which pull in the whole app.

### D10 — Trimmed state

An island page's client renders only islands, so the state script carries only the resources read inside islands and holes. This uses the per-instance resource attribution from `component-holes`. Static content's data stays in the markup and isn't sent twice.

### D11 — Builds on component-holes and lazy-chunk-delivery

Both have shipped. `render.hydrate` extends `render` from `auto-render-selection`, and `prerenderRoute`'s options gain `islands` beside `holes` (a MODIFIED delta against `build-tool-prerender`). Island chunks are lazy chunks under `lazy-chunk-delivery`'s rules: never script-tagged, CSS on the entry stylesheet.

## Follow-up: explicit islands mode

`render.hydrate.mode: 'explicit'` would skip inference and make only `island: true` components islands, failing the build on an unserializable prop instead of lifting. With the probe-gated registry (D8), its chunk-graph benefit is gone: only probed island modules become dynamic-import targets either way. What's left is predictability. Not in this change: `mode: 'app'`, `routes` pins and the `island` option already cover opting out. Pick it up if inferred boundaries surprise users in practice.

## Risks / Trade-offs

- [A module-scope activity updated by a timer or global listener is shared by two islands] → Both import the same module instance in the browser, so they stay in sync. A static component reading it never updates, so docs say to read browser-changing state only from interactive components.
- [Inference collapses a page to the root] → That's today's behavior. The report names the root's signals and the lifts, and `island: false` or moving the subscription down fixes it.
- [Document navigation between island pages feels slower than SPA routing] → Island pages are cached (static or reactive) and ship little JS. Prefetching is a later option. `render.hydrate.routes: 'app'` keeps any section as an SPA.
- [The annotation regex misses a binding shape] → The binding has no source key, so it lifts instead of breaking. Tasks add fixtures for each export shape.
- [A component reads `window` at module scope and assumes the app entry ran first] → `setup` covers boot order. The report lists each route's islands so a missing setup step is easy to trace.

## Migration Plan

- Apps: nothing to change. Routes whose root is interactive hydrate as today; others become islands on the next build. `render.hydrate: { mode: 'app' }` restores today's behavior everywhere.
- Apps that pass route assets to `createRoutes` also pass `documentRoutes` from the shell global. Without it, links to island routes from SPA pages still work, but they client-render the whole route.
- `apps/loom`: check the production report. Pin `/docs/*` to `app` if its layout's signals collapse it anyway, or keep islands if the report shows a real JS saving.
- Rollback: revert the changesets. Every route hydrates as the whole app again.
