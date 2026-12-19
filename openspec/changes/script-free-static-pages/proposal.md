# Keep static pages script-free

## Why

A page with nothing interactive needs no JavaScript, and `auto` hydration ships it none. But when the hydration decision rejects islands, those pages go back to loading the whole app, although they never needed the islands entry the decision turned down.

Two bugs in `@loom-js/build` 0.11.0 sit on the same rule, both reproduced on the fixtures:

- `loom prerender` adds the app's scripts to a page `loom build` left script-free, when the build has no islands entry (`/legal` goes from 0 to 2 module scripts).
- A page with nothing interactive but with client-stitched holes ships no script, so nothing fetches its holes. The `render-app` fixture's `/list` has 12 holes and no script: every visitor keeps the anonymous fallback.

## What Changes

- A route is **script-free** when its root isn't interactive, it has no islands, and it has no holes that need the client to stitch them. Such a route stays script-free whatever the hydration decision says, and in `loom prerender` re-runs.
- The hydration decision covers only routes that have islands. A build whose only `auto` island routes are script-free makes no decision.
- Under `auto`, a route with no islands but with holes hydrates as `app` when `render.stitch` is `'client'`, so its holes are filled. With `'ssi'` or `'esi'` the host fills them and the route stays script-free.
- A route pinned to `islands` in that situation fails the build, naming the route and the ways out.
- The report says `no JS` for a script-free route in every build, not only in builds with an islands entry.
- To load the app on such a page, pin it with `hydrate.routes: { '/legal': 'app' }`, as today.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `island-delivery`: which routes ship no script, client-stitched holes, when the islands entry is built, and when shells carry the app entry URL.
- `hydration-decision`: the checks and a rejection cover only routes with islands.

## Impact

- `packages/build/src/`: `islands.ts` (selection), `hydration-decision.ts`, `prerender.ts`. The handler and manifest shape don't change.
- Tests: `packages/build/tests/islands.test.mjs`, and the `render-app` suites whose hole pages now hydrate as `app`.
- Docs: `build-tool` and `hydration` topics.
- Release: `@loom-js/build` patch. `@loom-js/create` already targets `^0.11`.
- The docs app's output doesn't change: every one of its routes has something interactive.
