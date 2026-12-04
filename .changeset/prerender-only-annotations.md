---
'@loom-js/build': patch
---

Component names and source keys no longer ship to the browser. A production build now runs a second esbuild build with the same options and entries, annotated, and keeps only its prerender bundle; the client build is left unannotated, so its chunks match an unannotated build exactly and css-module class names still match the prerendered markup. With devtools on, client modules are named and their activities labeled as before, but they never carry source keys. The second build adds about 90 ms on the docs app.
