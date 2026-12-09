---
'@loom-js/core': minor
---

Templates can be precompiled. The new `@loom-js/core/precompile` entry runs core's template string stages (component elements, whitespace collapse, table scope, attribute slots) at build time, and `rewriteTemplates` rewrites a parsed module's component templates to pass the result; components accept it in place of the call-site chunks. Core's own elements (`Picture`, `Svg`, `RouteLink`) ship precompiled. When a build defines `__LOOM_PRECOMPILED_TEMPLATES__` as `true`, core drops those stages from the bundle. Apps built without it read templates at runtime as before.
