---
'@loom-js/create': patch
---

Scaffolds target `@loom-js/core` 0.25 and `@loom-js/build` 0.8. The app template passes the build's `window.__DOCUMENT_ROUTES__` to `createRoutes({ documentRoutes })`, so routes the build hydrates as islands load as documents.
