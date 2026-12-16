---
'@loom-js/core': minor
---

`hydrateIslands` moves to its own entry, `@loom-js/core/islands`, and `@loom-js/core` no longer exports it. Bundlers count every module a package's main entry re-exports as reached by each page that imports it, so app-hydrated pages in an islands build were loading the island runtime. Apps that call `hydrateIslands` themselves change the import.
