# Proposal

## Why

After `auto-render-selection`, one visit read anywhere on a page makes the whole page `server`: rendered on every request, never cached. A docs page with a signed-in account menu pays full render cost and full origin latency for one small personalized subtree, while the rest of the page is the same for every visitor. Core already records which component made each visit read, so the build can see exactly which subtree varies per visit and can cache the rest.

The pattern is older than any framework. Micro-frontends composes a page from fragment URLs that the layer in front of the origin stitches in: SSI at the web server, ESI at the CDN. Loom can infer the fragments instead of asking teams to cut them by hand.

## What Changes

- **Holes.** The outermost component instance that read the visit becomes a hole. The page around it is the shell, and the shell's mode follows only the reads outside its holes, so a page whose visit reads all sit inside holes can be `static` or `reactive` again. A visit read by the app's root instance leaves the page `server`, as today.
- **Escape hatch.** `component(template, { hole: true })` forces a boundary, which merges the holes below it into one, or caches a subtree on its own tags. `{ hole: false }` never makes that instance a boundary, so its reads move to the nearest ancestor that can be one. Inference stays the default.
- **Core: `renderPage({ holes: true })`.** Server output marks each hole's markup with boundary comments and returns `holes`: each hole's id, component, and the visit and resource dependencies made inside it. Without the option, output is unchanged.
- **Shell and fallback.** A shell is always rendered without the visitor's headers or cookies. Each hole in it becomes an include marker that wraps the anonymous render of that hole as fallback markup.
- **Fragment URLs.** The handler serves each hole at `/_loom/fragment/<private|shared>/<hole-id><page-path>`. It renders the page, extracts the hole, and returns its markup plus a state script for the resources read inside it. A hole that read a header or cookie is `private` (rendered with the request, `no-store`). Any other hole is `shared` (rendered anonymously, cached under its own `Cache-Tag`), which is fragment caching through the existing purge contract.
- **Stitching.** `render.stitch` picks how markers become content: `client` (default; `hydrate` fetches holes and primes their state before rendering), `ssi` (nginx) or `esi` (Varnish, Fastly, Akamai). `loom serve` processes all three, so every mode is testable locally. Edge-function stitching and handler streaming stay with platform adapters.
- **Report and manifest.** Each route lists its holes with class and dependencies. A route with more than eight holes is flagged, with the suggestion to put `hole: true` on a shared ancestor.
- Out of scope: islands (shipping JS only for interactive subtrees), composing fragments from other builds, and subtree-only renders. Each fragment request renders the whole page in v1.

## Capabilities

### New Capabilities

- `render-holes`: how core finds hole boundaries and reports them from a server render, the `hole` component option, and how holes change a route's mode selection, report and manifest.
- `fragment-delivery`: the shell and its include markers, fragment URLs and their cache classes, the `render.stitch` modes, client stitching in `hydrate`, and `loom serve` processing.

### Modified Capabilities

None yet. `auto-render-selection`'s `render-mode-selection`, `render-dependencies` and `build-tool-server-output` aren't archived; once they are, the selection and handler requirements here are rewritten as deltas against them before this change archives (design D10).

## Impact

- `packages/core`: `src/types.ts` and `src/component.ts` (`hole` option), `src/lib/render-dependencies.ts` (per-instance attribution, boundary resolution), `src/server.ts` (`renderPage` `holes` option), `src/boot-contract.ts` (marker and hole-state constants), `src/hydrate.ts` (client stitching and hole-state priming). Minor changeset.
- `packages/build`: `src/config.ts` (`render.stitch`), `src/render-modes.ts` (selection past holes), `src/prerender.ts` (shells with markers), `src/server-handler.ts` (fragment endpoint, emitted whenever a hole exists), `src/serve.ts` (SSI/ESI processing, fragment cache), fixture app and tests. Minor changeset.
- Lands after `auto-render-selection` and builds on its recorder, handler, tags and `loom serve`. Islands follow as a separate proposal, and will reuse the per-instance attribution added here.
- `apps/loom`: no change. It reads no visit input.
- Docs: `docs/topics/10-server-rendering.md` (holes, the `hole` option), `docs/topics/15-build-tool.md` (fragments, `render.stitch`, cache classes). Pushed and published to Contentful.
