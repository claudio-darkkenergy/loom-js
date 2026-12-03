---
'@loom-js/core': minor
---

Add `visit()` and `renderPage`. `visit()` reads the current visit (`path`, `searchParams`, `header(name)`, `cookie(name)`): the render's `request` on the server, `location` and `document.cookie` in the browser. `@loom-js/core/server` gains `renderPage(app, { window, url, request, maxWait })`, which resolves `{ html, state, dependencies }`. The dependencies list every visit read (except `path`), route `searchParams` read and `resource` key, each with the component that read it, never the values. `renderToString` and `renderToStringSync` also accept `request`.
