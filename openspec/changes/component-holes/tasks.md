# Tasks

## 0. Before starting

- [x] 0.1 Confirm `auto-render-selection` has landed and start from its tree; rewrite the selection and path-ownership requirements as MODIFIED deltas against its archived specs (design D10) and check `openspec validate component-holes --strict` passes
- [x] 0.2 Check `SOLID-AUDIT-REPORT.md` for open violations in `packages/core/src/{component,server,hydrate,boot-contract,types}.ts`, `src/lib/render-dependencies.ts` and `packages/build/src/{config,render-modes,prerender,server-handler,serve}.ts`; resolve any 🔴 before adding code

## 1. Core: boundaries and marked output (`@loom-js/core`)

- [x] 1.1 `src/types.ts` + `src/component.ts`: `hole?: boolean` on `ComponentOptions`, recorded against the template function — type test covers the option
- [x] 1.2 `src/lib/render-dependencies.ts`: attribute reads per instance and resolve boundaries after the render (outermost reader, root excluded, `hole: true` forces, `hole: false` lifts reads to the parent) — `tests/unit/render-holes.spec.ts` covers every render-holes boundary and option scenario
- [x] 1.3 `src/boot-contract.ts`: boundary comment, include marker and hole-state script constants shared by server, build and client
- [x] 1.4 `src/server.ts`: `renderPage({ holes: true })` wraps each boundary's DOM range in boundary comments and returns `holes` (ids, component, visit and resource dependencies) — server spec covers marked output, byte-identical default, and a key read inside and outside a hole
- [x] 1.5 `src/hydrate.ts`: fetch unresolved markers with same-origin credentials under `maxWait`, replace fallbacks, prime every hole-state script, keep the fallback on failure — `tests/unit/hydrate-holes.spec.ts` covers client stitch, fragment failure, pre-stitched page, and no-marker parity
- [x] 1.6 Exports; `pnpm -F @loom-js/core type-check type-check-tests test-ci` green; record the browser bundle delta of the stitching path
- [ ] 1.7 Docs: `docs/topics/10-server-rendering.md` gains Holes (inference, `hole` option, anonymous fallback, values through `resource`); `docs/content-map.md`; push + publish to Contentful
- [x] 1.8 Changeset: minor for `@loom-js/core`

## 2. Build: selection, shells and fragments (`@loom-js/build`)

- [x] 2.1 `src/config.ts` + `resolve-config.ts`: `render.stitch` (`client` | `ssi` | `esi`), rejected otherwise before any render — unit test for the invalid-mode scenario
- [x] 2.2 `src/render-modes.ts`: select from visit reads outside holes; explicit static/reactive accepted when every read is in a hole; explicit server renders whole — pure-function cases for each selection scenario
- [x] 2.3 `src/prerender.ts`: probe with `holes: true`, classify each hole, write static shells with markers and fallback in the configured stitch syntax; report and manifest list holes, flag routes above eight — fixture tests for the report line, manifest, too-many-holes flag, and ESI/SSI output
- [x] 2.4 `src/server-handler.ts`: emit the handler whenever a hole exists; render reactive shells anonymously with `Cache-Tag` from keys outside holes; serve `/_loom/fragment/<class>/<id><path>` with class-specific rendering and headers, hole-state script, 404 for unknown ids — tests per fragment-delivery handler scenario, including the forged-class case
- [x] 2.5 `src/serve.ts`: process SSI and ESI includes, pass client markers through, cache shared fragments by URL and tag, never cache private ones — HTTP tests for the ESI loop and a shared-fragment purge that leaves shells cached
- [x] 2.6 Fixture app: a reactive docs route with a cookie-reading `AccountMenu`, a `LatestPosts` with `hole: true`, a twelve-item list of cookie readers, and a root-level header read on one route
- [ ] 2.7 Docs: `docs/topics/15-build-tool.md` gains Holes and fragments (URLs, cache classes, `render.stitch`, tested hosts, `loom serve`); push + publish
- [x] 2.8 Changeset: minor for `@loom-js/build`

## 3. Integration

- [x] 3.1 `apps/loom` production build: no holes in the report, every `index.html` byte-identical to a pre-change build (diff two `--outDir` builds)
- [x] 3.2 CLAUDE.md "App build patterns" and `.claude/skills/skill-config.md`: holes, fragment endpoint, `render.stitch`
- [x] 3.3 `pnpm build`, `pnpm -F @loom-js/core -F @loom-js/build test-ci`, `pnpm format:check` all green
