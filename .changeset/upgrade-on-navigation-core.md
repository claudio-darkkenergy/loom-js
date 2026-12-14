---
'@loom-js/core': minor
---

`hydrateIslands` takes `upgrade: { entry, documentRoutes?, maxWait? }`. The first plain link click or `route()` call from an island page pushes the target URL and imports the app entry, whose `hydrate` renders the target and swaps it in, so the page becomes the app without a document load. Hovering or focusing a link preloads the entry. Document routes, modified clicks and downloads keep their browser behavior, and a failed import or a mount past `maxWait` loads the target as a document.
