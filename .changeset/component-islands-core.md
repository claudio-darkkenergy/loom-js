---
'@loom-js/core': minor
---

Add islands. `renderPage(app, { islands: true })` marks each island, the outermost instance with an event binding, a mount handler or a subscription to an activity it doesn't own, with boundary comments carrying its source key and serialized props. Boundaries move to the parent until their props serialize, and markup `children` are adopted, not re-rendered. It returns `islands`, `lifts`, and `interactiveRoot` when the page must hydrate whole. `component(template, { island })` forces or prevents a boundary. New `hydrateIslands({ registry })` stitches holes, then imports, renders and swaps each island on its own, leaving markup outside islands untouched. `createRoutes({ documentRoutes })` names patterns `route()` never claims, and island pages navigate by document. `@loom-js/core/devtools` gains `sourceComponent` for the build tool's source keys.
