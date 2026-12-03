---
'@loom-js/create': patch
---

The server template's `prerenderRoute` takes the build's `request` and renders through core's `renderPage`, so `loom build` can choose each route's render mode.
