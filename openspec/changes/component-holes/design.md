# Design — component-holes

## Context

```
auto-render-selection   page reads cookie anywhere ──► whole page server, no-store

this change             probe (anonymous) ──► holes = outermost visit-reading instances
                                    │
                        shell ──────┴─► static or reactive (reads outside holes) + include markers + fallback
                        hole  ──────────► /_loom/fragment/<private|shared>/<id><path>
                                    │
                        stitch:  client (hydrate fetches) │ ssi (nginx) │ esi (CDN) │ adapter (edge fn)
```

- `auto-render-selection` records each visit and resource read with the reading component (its D9), and names component-level splits as the follow-up on that data.
- Every context carries its DOM range (`ctx.root`, a node or a node array) and its children (`src/lib/devtools/tree.ts` walks them), so core can find each instance's markup at serialization.
- `hydrate` renders the app detached and swaps the root once (`src/hydrate.ts`). The server markup is discarded at the swap, so until islands exist, holes matter for first paint, crawlers and CDN cost, and the client still renders every hole itself.
- Micro-frontends (Geers) composes pages from fragment URLs stitched by SSI or ESI in front of the origin. This change uses the same contract, with fragments inferred from the dependency graph instead of cut by teams.

## Goals / Non-Goals

**Goals:**

- A page with a small personalized subtree is cached like a page without one.
- Nothing personal ever reaches a shared cache: shells and shared fragments render without the visitor's headers and cookies.
- One fragment contract that SSI, ESI, an edge function or the browser can stitch, with the same URLs in every mode.
- Fragment caching falls out of the same contract: a shared fragment is purged on its own tags.
- Nothing changes for an app with no holes.

**Non-Goals:**

- Islands. The client still hydrates the whole app; the next proposal ships JS only for interactive subtrees and reuses the per-instance attribution added here.
- Subtree-only renders. A fragment request renders the whole page and extracts the hole.
- Edge-function stitching (Cloudflare `HTMLRewriter`, Vercel middleware) and streaming shells with out-of-order hole fills. Both are adapter work on this contract.
- Fragments from other builds or teams. The URL is a contract, so that's possible later, but it's not designed here.

## Decisions

### D1 — A hole is the outermost instance that read the visit

The reading instance is where the per-visit branch starts. Everything outside it didn't read the visit, so its markup is the same for every visitor. That invariant is what makes the shell shareable and keeps hole ids stable across visits: any structure that depends on the visit is inside a hole. The app root can't be a hole, because a hole there is the whole page, which is `server`.

_Alternative:_ the nearest common ancestor of all reads, one hole per page. Rejected: it grows to the layout as soon as two reads are far apart, and the page is back to `server`.

### D2 — `hole` as a component option

Inference covers the default. `hole: true` covers merging (one fragment request instead of many) and caching a subtree on its own tags. `hole: false` covers a reader that shouldn't be split from its parent. Putting it on `component()` keeps the override next to the code it describes, and `render.routes: 'server'` already covers "never split this page". No `defineElement` option yet; islands will revisit element boundaries.

### D3 — Core marks boundaries after the render, not during it

Core records reads per instance while rendering, then walks the context tree once at the end to resolve boundaries (D1, D2) and wraps each boundary's DOM range in comment pairs before serializing. Comments add no element, so CSS selectors and layout are unaffected. Resolving at the end avoids guessing a boundary before a descendant's read happens.

### D4 — Shells render anonymously

The handler renders a reactive shell on the first request after a deploy, and that request may carry a session cookie. The shell render gets the URL only, so whatever is cached can't derive from a visitor. The anonymous render of each hole is kept inside the marker as fallback markup, so a failed or skipped stitch still shows a complete page, sized close to the real one.

### D5 — Fragment class lives in the URL, trusted only in the safe direction

The shell's render is the only one that knows a hole's dependencies before any per-visit render, so it writes the class into the include URL. `shared` renders without headers and cookies, so a forged `shared` can only produce anonymous markup. If that render now records a header or cookie read, the response is `no-store`. `private` never enters a shared cache, so a forged `private` only costs a render.

_Alternative:_ render once with the request, then classify. Rejected: a shared fragment rendered with cookies can leak through a read the recorder can't see, and the cache would keep it.

### D6 — Ids are display name plus index

`AccountMenu-0` reads well in reports and URLs, and D1 makes the hole sequence the same for every visitor. Data can drift between a cached shell and a later fragment render (a list grows), so an id the render no longer produces is a 404 with `no-store`: the stitcher keeps the fallback, and the shell converges when its own keys purge.

### D7 — Stitch modes: client by default, SSI and ESI built in

`client` works on any static host. `ssi` (nginx `block`/`stub`, so the fallback shows on failure) and `esi` (`onerror="continue"` + `esi:remove`) are text transforms of the same marker, and cover self-hosted nginx, Varnish, Fastly and Akamai with no adapter. Edge functions need host APIs, so they stay with adapters, which can read loom's markers directly.

### D8 — hydrate stitches and primes

Stitching in `hydrate` means no app boot change: a root with no markers is untouched. Fetches share `maxWait`, so a slow fragment delays hydration by at most the bound the app already accepts. Hole state is primed before the detached render, so the client render of a hole reads the same resources as its server render. Visit values themselves are never dehydrated, the same rule as `server` pages: hole content that depends on a header or HttpOnly cookie reaches the client through a `resource` read inside the hole.

### D9 — Each fragment request renders the whole page

Extracting from a full render needs no prop serialization and no subtree entry point, and it's correct by construction. The cost is one render per private hole per view. The report flags routes with many holes, and `hole: true` on an ancestor merges them. Subtree renders are the optimization once a measured page needs them.

### D10 — Deltas against auto-render-selection's specs

`auto-render-selection` archived first, so the selection rules (`render-mode-selection`) and the handler's emission and path ownership (`build-tool-server-output`) are MODIFIED deltas against its specs. The rest is new capabilities.

### D11 — The build asks for holes through `prerenderRoute`

The prerender bundle has its own core instance, so the build can't call `renderPage` itself. `prerenderRoute(url, window, request, options)` gains a fourth argument, `{ holes: true }`, which the entry spreads into `renderPage`. It's additive: an entry that ignores it renders whole pages, and those routes behave as they did under `auto-render-selection`.

### D12 — Shell reads are reported, not derived

With `holes: true`, `renderPage` also returns `shell`: the visit and resource reads no hole contains. Selection, shell tags and shell state use it directly. Core knows the instance behind every read, so it reports the split instead of the build rebuilding it from names, which can't tell a hole's `search` read from one made outside any component (a module-level activity updated by the router). A read with no rendering instance is always outside every hole.

### D13 — Shell state leaves out hole-only keys

A shell's state script carries only the resources read outside its holes. If it carried an anonymous value for a key read only inside a hole (`user:me`), a failed stitch would prime that value and the client would render the visitor as signed out. Left out, the client fetches it, as the fragment-failure scenario requires.

## Risks / Trade-offs

- [Client stitch costs a round trip before hydration] → Bounded by `maxWait`; the fallback is visible meanwhile. Hosts with SSI or ESI avoid it.
- [Fallback-to-real swap shifts layout] → The fallback is the same component rendered anonymously, so its size is usually close; documented for components whose signed-in size differs a lot.
- [Many holes multiply page renders] → Report flag above eight holes, `hole: true` to merge, subtree renders later.
- [Hole ids drift when shell data changes] → 404 keeps the fallback; the shell is purged on its own keys.
- [A per-visit read outside `visit()` is invisible] → Same boundary as `auto-render-selection`. Shells and shared fragments render anonymously, so an invisible read can't put visitor data in a shared cache.
- [ESI and SSI dialects differ] → Output targets nginx SSI and ESI 1.0 with `onerror`; `loom serve` processes exactly that output, and the docs name the tested hosts.

## Migration Plan

- Apps: nothing to change. Apps with visit reads below the root get holes on their next build; `render.routes: 'server'` keeps a page whole.
- `apps/loom`: no visit reads, no holes, no output change.
- Rollback: revert the changesets. Pages with holes go back to `server`.
