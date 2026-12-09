---
'@loom-js/build': minor
---

Builds precompile component templates. Each component's `html` template is read once at build time, through `@loom-js/core/precompile`, and bundles ship without core's runtime template reader. Templates the build can't trace to a component, and malformed component syntax, fail the build with file and line; `templates: 'runtime'` keeps the reader for apps that need it.
