---
'@loom-js/build': patch
---

Production shells no longer script-tag lazily imported chunks. A lazy chunk renamed by the second CSS pass was tagged in every shell, so it was fetched and evaluated on page load instead of when its `import()` ran. CSS imported only by a lazy module still ships in the entry stylesheet in both dev and production, which every shell links.
