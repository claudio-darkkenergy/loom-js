---
'@loom-js/build': patch
---

Pages with nothing interactive stay free of JS when `auto` rejects islands, and when `loom prerender` re-renders a build. Pages whose only client work is stitching holes (`render.stitch: 'client'`) now hydrate as `app`: they shipped no script, so their holes were never filled. A route pinned to `islands` in that state fails the build.
