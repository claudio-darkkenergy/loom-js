# Tasks

## 1. Selection

- [x] 1.1 Tests first: `selectHydration` picks `app` for a static root with no islands and client-stitched holes, stays script-free with `ssi` and `esi`, and fails a pinned `islands` route naming the route and the ways out.
- [x] 1.2 Implement in `islands.ts`: `selectHydration` takes the stitch mode and the route's holes (none for a `server` route).

## 2. Decision

- [x] 2.1 Tests first: `decideHydration` ignores routes with no islands and returns `undefined` when they are the only `auto` island routes.
- [x] 2.2 Implement in `hydration-decision.ts` and its caller in `prerender.ts`.

## 3. Rendering

- [x] 3.1 Tests first, on the islands fixture: after a rejection `/legal` has no module scripts and is a document route, `/docs/a` loads the app, and no shell carries `__APP_ENTRY__`.
- [x] 3.2 Tests first: `loom prerender` leaves `/legal` script-free after a rejected build, and after a build that found no islands.
- [x] 3.3 Tests first, on the render fixture: `/list` scripts the app entry with `stitch: 'client'`, and in a browser its holes show the visitor's content; with `'ssi'` it has no scripts.
- [x] 3.4 Implement in `prerender.ts`: the decision and the missing-entry fallback apply only to routes with islands, `__APP_ENTRY__` only when a route has islands, and the report says `no JS` for every script-free route.
- [x] 3.5 Update the existing assertions that expect `/legal` to hydrate as `app` after a rejection.

## 4. Docs and release

- [x] 4.1 `docs/topics/15-build-tool.md`: which pages ship no JS, what a rejection leaves alone, hole pages, and the `app` pin for analytics. `docs/topics/11-hydration.md`: the same point under Limitations.
- [x] 4.2 Update the audit report entry and `CLAUDE.md` where they describe the decision.
- [x] 4.3 Changeset: `@loom-js/build` patch. Run `check-release-sync`.

## 5. Verify

- [x] 5.1 `test-ci` for build, create and loom; type-checks; `pnpm build`; `format:check`; `openspec validate --strict`.
- [x] 5.2 Compare the docs app's output with a build from before the change: no difference outside the manifest's build id.
- [x] 5.3 After the code is on main, push and publish the `build-tool` and `hydration` topics.
