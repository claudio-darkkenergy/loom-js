---
'@loom-js/esbuild-plugin-html-split': patch
---

Synthetic CSS entries get a unique name per build, so two builds running in the same working directory no longer delete each other's files.
