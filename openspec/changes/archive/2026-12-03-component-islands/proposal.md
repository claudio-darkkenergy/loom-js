# Proposal

## Why

A prerendered loom page ships the whole app and hydrates all of it: `hydrate` renders every component off-DOM and swaps the root once. A docs page whose only interactive parts are a search trigger and a theme toggle still downloads, parses and renders the code for every heading, paragraph and footer link, and throws the server markup away at the swap. `auto-render-selection` and `component-holes` made the server side follow what each component reads. This change does the same on the client: only components that do something in the browser ship JS.

Other frameworks ask for this by hand (Astro's `client:*` directives, React's `'use client'`). Loom's probe render already sees each instance's template plan, lifecycle hooks and activity subscriptions, so it can infer which subtrees are interactive. And because loom hydrates by settle-and-swap rather than by reconciling against server DOM, hydrating one subtree is the same operation as hydrating the app, scoped to a smaller range.

## What Changes

- **Islands.** During a server render, core records each instance's interactivity signals: event bindings in its template, `onMounted` / `onUnmounted` handlers, and subscriptions to activities that can change in the browser. The outermost interactive instance becomes an island; markup outside islands is kept as served and ships no JS. Route and location activities and `resource` reads don't count, because on an island page they can't change without a document load.
- **Escape hatch.** `component(template, { island: true })` forces a boundary; `{ island: false }` makes the instance's signals count as its parent's. Inference stays the default.
- **Props that can't cross lift the boundary.** An island hydrates from props serialized into the page. A prop that is a function or an activity, or `children` containing an interactive instance, moves the boundary to the parent, so instances sharing state end up in one island. Plain-markup `children` are kept as served nodes.
- **Core: `renderPage({ islands: true })`** marks each island with boundary comments carrying its id and serialized props, and returns `islands` (id, component, source module, props).
- **Core: `hydrateIslands({ registry })`.** Stitches holes first, then loads each island's module from the registry, renders it off-DOM and swaps its range when it settles. Each island settles and swaps on its own. Event replay is per island.
- **Router.** `createRoutes({ documentRoutes })` names patterns the router never claims: links to them navigate natively. On an island page, `route()` always does a document navigation, since there's no client route table. The build emits the list (island routes and `server` routes) into shells, as it already does for route assets.
- **Build: hydration modes.** `render.hydrate: { mode, routes, setup }` with `'auto'` (default), `'app'` or `'islands'`. Under `auto`, a route hydrates as islands when its root instance isn't interactive, and as the whole app otherwise. An explicit `islands` route whose root is interactive fails the build, naming the signal and the component. Unenumerated paths always hydrate as the whole app.
- **Build: the islands entry.** The build injects a source key (module path + export name) for every top-level component binding, and generates one islands entry with a lazy importer per island component found by any probe. Island-route shells script that entry instead of the app entry, link the same stylesheets as today, and dehydrate only the resources read inside islands. `render.hydrate.setup` names an optional module the entry imports first for app boot side effects.
- **Report and manifest.** Each route lists its hydration mode, its islands, and the JS it ships against the app entry.
- Out of scope: deferred island strategies (on visible, on idle, on interaction), HTML-over-the-wire navigation between island pages, and islands on unenumerated paths.

## Capabilities

### New Capabilities

- `island-boundaries`: the interactivity signals core records, how boundaries are resolved and lifted, the `island` component option, and `renderPage`'s island output.
- `island-hydration`: `hydrateIslands`, meaning registry loading, per-island settle-and-swap, adopted children, hole stitching first, per-island replay.
- `island-delivery`: the `render.hydrate` config and its selection rules, component source keys, the generated islands entry, island-route shells and trimmed state, and the report and manifest lines.

### Modified Capabilities

- `spa-routing`: adds document routes, which the router never claims, and document navigation from `route()` on island pages.

## Impact

- `packages/core`: `src/types.ts` + `src/component.ts` (`island` option), `src/lib/render-dependencies.ts` (interactivity signals per instance, boundary resolution), `src/lib/templating/` (expose a plan's event entries to the recorder), `src/lib/context/life-cycles.ts` (record `onMounted` / `onUnmounted` registration), `src/activity.ts` (subscription recording; router activities and resources marked static), `src/server.ts` (`islands` option), new `src/hydrate-islands.ts`, `src/lib/mount.ts` (mounting into a comment-delimited range), `src/lib/event-replay.ts` (per-range replay), `src/router.ts` (`documentRoutes`, document mode). Minor changeset.
- `packages/build`: `src/devtools-plugin.ts` becomes the general component-annotation plugin (names and source keys, always on when islands may be used), `src/config.ts` (`render.hydrate`), `src/render-modes.ts`, `src/prerender.ts`, new `src/islands-entry.ts`, `src/template.ts` (document routes, island scripts). Minor changeset.
- `packages/esbuild-plugin-html-split`: island chunks are lazy chunks, so they rely on the classification fix in `lazy-chunk-delivery`.
- Lands after `component-holes` (per-instance attribution, boundary comments, stitching) and `lazy-chunk-delivery`. Both are in flight.
- `apps/loom`: likely no change, since its layout subscribes to app activities and collapses to whole-app hydration. The production report confirms it, and `render.hydrate.routes` pins routes if needed.
- Docs: `docs/topics/11-hydration.md` (islands, inference, the `island` option, prop rules), `docs/topics/15-build-tool.md` (`render.hydrate`, report), `docs/topics/08-routing.md` (`documentRoutes`). Pushed and published to Contentful.
