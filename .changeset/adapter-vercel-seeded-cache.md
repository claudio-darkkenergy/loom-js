---
'@loom-js/adapter-vercel': minor
---

A deployment now starts with its enumerated reactive routes cached. Each becomes a prerender path backed by the one function, with the build-time render as its fallback and its cache tags and content version in its initial headers, so no visitor waits for a render after a deploy and a purge still refreshes it. Reactive files route to the function.
