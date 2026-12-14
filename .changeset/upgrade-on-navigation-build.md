---
'@loom-js/build': minor
---

Island pages upgrade to the app on navigation. Island shells carry the app entry's URL in `window.__APP_ENTRY__` and the islands entry passes it to `hydrateIslands`; `render.hydrate.navigation: 'document'` turns this off. The report's app figure for each route now counts the route's page chunk, not the app entry alone, and app shells in an islands build keep their page chunk's script tag. Concurrent builds in one directory no longer share a temp config file.
