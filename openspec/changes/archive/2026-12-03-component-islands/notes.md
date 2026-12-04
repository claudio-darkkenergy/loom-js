# Notes — component-islands

## Bundle sizes (task 2.5)

esbuild, minify, gzip -9.

| Bundle                                                                                | gzip     |
| ------------------------------------------------------------------------------------- | -------- |
| `hydrate` app entry (prime + hydrate, `activity`, `resource`, `createRoutes`), before | 18,953 B |
| same entry, after                                                                     | 19,267 B |
| minimal islands entry (`primeResources` + `hydrateIslands`, one importer)             | 3,640 B  |
| its shared chunk                                                                      | 3,148 B  |
| one island's chunk (component + templating runtime)                                   | 9,683 B  |

The app entry grew +314 B: the router's document-route check, `markBrowserStatic` on router and lazy-import activities, settle scopes and the replay session's `take` / `dispatch`. An island page boots on 6.8 KB and loads 9.7 KB more for its first island. Later islands share the templating runtime.

## Deviations from tasks

- Signals (1.2) are read from the settled context tree after the render (plan entries, life-cycle handler lists, effect and binding activities), not recorded while rendering, so nothing new runs in the browser. Subscriptions to activities the instance owns aren't signals (design D1, refined during apply).
- Event replay (2.3) and document routes (2.4) are covered in `tests/unit/hydrate-islands.spec.ts` rather than by extending `hydrate-event-replay.spec.ts` and `route-activation.spec.ts`: both need served island markup from a real `renderPage`.
- Per-island settle (2.2): core's settlement counter is per window, so each island's synchronous render runs in a settle scope. An island that started no async work swaps at once; one that did waits for the window to settle, bounded by `maxWait`.

## Islands entry (design D8, revised during apply)

The first implementation built the entry in one pass from a static scan of every exported component. On the docs app, which has no island routes, `/docs/routing` went from 13 to 36 module scripts, root chunks from 21 to 89, and app JS from 164 KB to 191 KB. The build now probes first and rebuilds with an entry for the probed island components only when some route hydrates as islands; otherwise the output is unchanged.

## Docs app (task 4.1)

Production build: every route hydrates as `app`, because the root (`PageLayout`) registers `onMounted` / `onUnmounted`. No islands entry is built, so no route needs pinning with `render.hydrate.routes`. `createRoutes` now gets `documentRoutes` from `window.__DOCUMENT_ROUTES__` (an empty list for this app).

Compared with the post-holes build: the same 13 module scripts on `/docs/routing` and the same 21 chunks. HTML differs only in the document-routes line, the core version badge (0.23.0 → 0.24.0) and the content of the two topics and benchmark results republished since.

Client JS grew 64,775 → 66,728 B gzip (+1.9 KB, +3%). Most of it is the component names and source keys every build now injects (31 source keys in the client bundle); the rest is core's router and settlement additions. The client never reads source keys (`hydrateIslands` reads them from the served comments); only the prerender bundle does.

Follow-up: inject names and source keys into the prerender bundle only (for example, an annotation module imported by the prerender entry, listing component modules from an analysis pass), unless devtools is wired, so client bundles carry neither.
