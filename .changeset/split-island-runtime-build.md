---
'@loom-js/build': patch
---

The generated islands entry imports `hydrateIslands` from `@loom-js/core/islands`, so app-hydrated routes in an islands build no longer load the island runtime.
