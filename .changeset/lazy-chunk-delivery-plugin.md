---
'@loom-js/esbuild-plugin-html-split': patch
---

Two-pass builds (`twoPassCss`) no longer script-tag lazily imported chunks in every shell. The plugin read pass two's outputs against pass one's dynamic-import edges, so a lazy chunk that pass two renamed (for example because its CSS-module class names changed) fell into `common.js` and was fetched and run eagerly. Classification now uses the edges of the output set it classifies.
