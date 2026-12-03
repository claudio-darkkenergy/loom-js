---
'@loom-js/create': patch
---

The server template's `prerenderRoute` forwards the build's options to `renderPage`, so per-visit subtrees can be split out as holes.
