---
'@loom-js/build': minor
---

Split per-visit subtrees out of pages as holes. Production builds pass `prerenderRoute` a fourth argument, `{ holes: true }`, to forward to `renderPage`, and select each route's mode from the reads outside its holes, so a page whose only visit reads are in holes can be `static` or `reactive`. Shells are rendered anonymously, with an include marker and fallback per hole and state trimmed to the shell's own keys. The handler serves each hole at `/_loom/fragment/<private|shared>/<id><path>`: private fragments render with the visitor's request and are never shared; shared ones render anonymously and are cached and purged on their own keys. `render.stitch` writes markers for `client` (stitched by `hydrate`), `ssi` or `esi`, and `loom serve` stitches all three. The report and manifest list each route's holes and flag routes with more than eight.
