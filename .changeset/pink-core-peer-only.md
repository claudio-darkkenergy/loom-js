---
'@loom-js/pink': patch
---

`@loom-js/core` is now only a peer dependency of pink (`>=0.6.0 <1.0.0`), no longer also a regular dependency. Pink stops getting a version bump with every core release; it bumps only when core moves outside the peer range. npm and pnpm install the peer automatically.
