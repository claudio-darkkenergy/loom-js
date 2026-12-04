---
'@loom-js/build': minor
---

Hydrate only the interactive parts of a page. New `render.hydrate: { mode, routes, setup }` chooses `app` or `islands` per route: under `auto`, a route whose root isn't interactive hydrates as islands, and one with no islands ships no JS. The build generates `static/js/islands.js` in the same build, with a lazy importer per exported component; island-route shells script it instead of the app entry and dehydrate only what islands read. Every shell lists document routes in `window.__DOCUMENT_ROUTES__` for `createRoutes({ documentRoutes })`. Probes pass `{ holes, islands }` to `prerenderRoute`. The report and manifest give each route's hydration mode, islands, lifts and boot JS. Every build now names components and injects source keys; `devtools` controls only the inspector loader and activity labels.
