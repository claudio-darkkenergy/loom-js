# @loom-js/adapter-vercel

## 0.2.0

### Minor Changes

- 436fa6e: A deployment now starts with its enumerated reactive routes cached. Each becomes a prerender path backed by the one function, with the build-time render as its fallback and its cache tags and content version in its initial headers, so no visitor waits for a render after a deploy and a purge still refreshes it. Reactive files route to the function.

## 0.1.1

### Patch Changes

- f4b0fe1: No code changes: the first release published by the release workflow, which validates the package's trusted publisher on npm.

## 0.1.0

### Minor Changes

- 795d485: First release. `adapter: vercel()` in `loom.config.ts` deploys a loom build to Vercel: public files, one function for `server` and `reactive` paths and fragments, and CDN purging when a content source reports a change.
