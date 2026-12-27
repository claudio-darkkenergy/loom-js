---
'@loom-js/core': minor
---

New entry `@loom-js/core/freshness` with `watchVersion({ onNewVersion, interval })`. While the page is visible it compares the page's `loom-version` meta tag with the `Loom-Version` header of a cookie-free `HEAD` for the same URL, and reports each newer version once without changing the page. After a client-side navigation it takes the new URL's first version as the baseline; pages and URLs without a version are never checked.
