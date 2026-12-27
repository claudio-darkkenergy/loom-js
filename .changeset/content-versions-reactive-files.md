---
'@loom-js/build': minor
---

Reactive pages and shared fragments now carry a content version: a `Loom-Version` header and a `<meta name="loom-version">` tag, hashed from the resource values the render read, so an unchanged re-render keeps its version. `prerender.files` serves files rendered from content (a search index, a feed, `llms.txt`) the way reactive pages are served: checked at build, rendered and tagged by the server handler, purged with the keys they declare, and written to `outDir` in dev. The handler runs `setup` before a change source as well as before a render. `loom serve` answers `HEAD` from the cached `GET`. `AdapterContext` gains `render(path)`, which answers a path through the built handler as an anonymous first request would.
