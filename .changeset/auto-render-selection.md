---
'@loom-js/build': minor
---

Pick each route's render mode from what it reads. Production builds probe every enumerated route and select `static`, `reactive` (rendered on request, cached at the CDN and purged when a resource it read changes) or `server`. A new `render: { mode, routes }` config sets modes by path pattern, including `client`. An explicit `static` or `reactive` route whose render reads the visit fails the build. Builds write `server/manifest.json`, and `server/handler.js` (a fetch handler) when any path renders on request. The prerender entry can export `changeSources`, served at `POST /_loom/changes/<source>` behind `LOOM_CHANGES_SECRET_<SOURCE>`, answering with the cache tags to purge. New `loom serve` runs a build as a reference CDN.

Breaking: `prerenderRoute(url, window)` is now `prerenderRoute(url, window, request)`, and its output may carry `dependencies` (from core's `renderPage`). Output without them counts as depending on nothing, so the route stays static.
