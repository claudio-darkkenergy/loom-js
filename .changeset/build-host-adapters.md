---
'@loom-js/build': minor
---

`defineConfig` accepts `adapter`, which turns a finished production build into a host's own output. It runs once at the end of `loom build` and `loom prerender`, and fails the build early when the host can't serve the configured `render.stitch`. The `Adapter` and `AdapterContext` types are exported for writing one.
