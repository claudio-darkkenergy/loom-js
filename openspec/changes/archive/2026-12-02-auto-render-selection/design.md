# Design — auto-render-selection

## Context

```
today       prerender.routes ──► render ──► validate ──► write index.html   (every route static, fresh per deploy)
                                                         shell.html         (everything else client)

this change prerender.routes ──► probe ──► dependencies ──► select ──► validate ──┬─► static:   write index.html
                                           visit reads        ▲                   ├─► reactive: handler + Cache-Tag per resource key
                                           resource keys      │                   ├─► server:  handler, no-store
                                           (per component)  render.routes         └─► manifest + report

content event ──► /_loom/changes/<source> ──► changeSources[source](request) ──► tags ──► host purges ──► only dependent pages re-render
```

- The build already renders every enumerated route through `prerenderRoute(url, window)` (`packages/build/src/prerender.ts`), from the same build as the client, so markup, css-module names and the core instance match.
- `resource(key, fetcher)` (`packages/core/src/resource.ts`) is already the data seam: per-window, keyed `<domain>:<id>`, dehydrated through `serializeState`. Its spec leaves TTL and invalidation to the app, and freshness to the key. This design keeps that: the cache inside a window is unchanged; invalidation happens across requests at the CDN.
- Core has no notion of a request: `renderToString` takes a `url`. Settlement tracking (`lib/settlement.ts`) is the precedent for per-window recording of what a render does.
- The docs app rebuilds the whole site on every Contentful publish (`app-edge-caching`). `server-first-loom-app` D8 left `prerenderRoute` as the ISR seam and named that rebuild as the cue to replace.

## Goals / Non-Goals

**Goals:**

- A route's mode follows from what its render depends on, and the build says why.
- Freshness is change-driven: a content event re-renders exactly the pages that read the changed data. No timers.
- An explicit mode that would share one visit's output across visitors fails the build.
- Server output is a plain fetch handler plus a purge contract any host adapter can implement.
- Nothing changes for an app that calls neither `visit()` nor exports `changeSources`.

**Non-Goals:**

- Platform adapters (Vercel, Cloudflare, Fastly, Netlify). They map the handler, manifest, `Cache-Tag` and the changes response onto host routing and purge APIs.
- Time-based revalidation. A source with no change events is deploy-grained `static`, or `server` when it must always be fresh.
- Streaming responses, server mode under `loom dev`, and component-level splits (see Follow-up).

## Decisions

### D1 — Record reads during the probe, don't analyze source

The probe records what the page actually reads. Static analysis would flag dead branches and miss reads behind lazy routes and transforms, and the build already pays for the render.

### D2 — `visit()` is one explicit accessor

`visit()` resolves through the window provider seam, so it reads the render's `Request` on the server and `location` / `document.cookie` in the browser. `path` is not a dependency (the route already is the path), so it's unrecorded. `searchParams`, `header` and `cookie` are recorded, because one file or one cache entry can't vary by them. Reads are recorded even when they return `undefined`: the probe has no cookies, and the read is what matters.

_Alternative:_ intercept `document.cookie` and `location.search` on the injected window. Rejected: a server window has no headers, interception is per-DOM-implementation work (jsdom's `location` is unforgeable), and one accessor gives the reader and the recorder one seam.

_Alternative names:_ `request`, `http`, `network` and `connect` read as doing I/O. `client` collides with the render-mode vocabulary. `identity` and `session` imply auth.

### D3 — Resource keys are the dependency graph

Every `resource()` call during a server render records its key, hit or miss, primed or fetched. That turns the existing data seam into a route → keys graph with no new API and no app tagging. Data loaded outside `resource` is invisible, the same boundary dehydration already has.

### D4 — Change-driven invalidation instead of timers

A timer is a guess: too short re-renders for nothing, too long serves stale content. A content event knows what changed. Each content source maps its events to keys once (`changeSources.<name>`), and the graph decides which pages are affected. Publishing a new docs topic changes the listing key, which every docs page reads through the nav, so every docs page is purged. That's correct, because their nav changed.

`changeSources` lives in the prerender bundle, not the config: it runs in the handler at request time, and the config isn't shipped.

Sources are named because one app can have several (a CMS, a commerce backend). A single endpoint would make one function sniff vendors from headers, and one shared secret would mean a leak at either vendor exposes both and rotation touches every webhook at once. Named sources converge on resource keys, so tagging never knows which source a key came from.

### D5 — Tags are derived per response, hashed, and bounded

Tags come from the response's own render, not the build manifest, so a page whose dependencies change after deploy is still tagged correctly. Keys are hashed into header-safe tags (`loom-<hash>`), the same in every build. Above 64 keys a response tags namespaces instead (hosts cap tag counts; 64 fits the strictest common limit), and a changed key reports its namespace tag too. A per-build tag lets an adapter purge everything a deploy produced.

### D6 — The endpoint authenticates; the host purges

Each `/_loom/changes/<source>` is off unless `LOOM_CHANGES_SECRET_<SOURCE>` is set, and the bearer check happens before app code runs. Webhook signature checks specific to a CMS stay in that source's function. The handler reports tags and doesn't purge, because purging is a host API call: the adapter wraps the endpoint, or a webhook relay calls it and then calls the host.

### D7 — Reactive routes are never public files

A host serves files before functions, so a reactive route written as `index.html` would shadow the handler forever. Reactive routes are rendered on the first request after deploy and cached from then on. An adapter whose host supports seeding a function's cache can render them at build from the manifest.

### D8 — Auto never picks `client`, and failures still fail

A probe that throws or times out is a bug or an outage. Downgrading to `client` would ship empty pages to crawlers without anyone noticing. `client` is only explicit, or the fallback for unenumerated paths without a rule.

### D9 — Dependencies carry the reading component

Each recorded read names the component instance (display names, as devtools uses) whose render or transform made it. It makes the report actionable (`/account → server: cookie:session in AccountMenu`), and it's the data component-level splits need.

### D10 — Generated handler, `loom serve` as reference CDN

`server/handler.js` is a tool-generated esbuild entry that imports the prerender bundle, the shells and the manifest, with linkedom bundled in, so it has no `node_modules` dependency at runtime. `loom serve` runs it behind an in-memory tag cache that implements the purge contract, so the whole loop (render, tag, change, purge, re-render) is tested locally and adapters have a reference to match.

### D11 — Lands after `loom-dev-parity`

Both edit `prerender.ts`, `config.ts`, `cli.ts` and the same `build-tool-prerender` requirement. Selection goes inside `loom-dev-parity`'s `renderRoutes` step, and the delta spec is rewritten against its replacement requirement before archive.

### D12 — Reactive renders are anonymous

A reactive response is cached for every visitor, but the request that renders it belongs to one visitor. The handler passes reactive renders the URL only, so a read the recorder can't see (app code reading the request in `prerenderRoute`) can't put that visitor's data in the CDN. If a reactive render records a visit read anyway, as on a path the probe never covered, the response is `no-store` and the read is logged, so the page renders correctly and the route can be reclassified.

## Follow-up: component-level splits

Not in this change. A page's mode is the aggregate of its components' dependencies (D9), so the same graph can drive splits within a page. Holes and islands answer different questions, and one component can be both:

```
                     ships no JS              ships JS (island)
cached with page     Footer, TopicBody        SearchTrigger
per-visit hole       Greeting                 AccountMenu
```

- `component-holes` (proposed): each visit-reading subtree is served at a fragment URL and stitched by the client, SSI, ESI or an adapter. Fragment caching comes with it, because a shared fragment carries its own `Cache-Tag`.
- Islands (next): per-boundary hydration and a bundler split that keeps static components out of client JS. The router client-routes only to routes whose code and data the browser has, and uses document navigation for the rest.

## Follow-up: `loom setup changes`

Lands with the first adapter. It's an explicit, run-once command (and the way to rotate), never part of `loom build`, so a CI build can't regenerate the secret and break the webhook match. For each entry in `changeSources` it generates that source's secret, writes it to `.env.local`, then calls two plugin hooks: the adapter's, to set the runtime env var on the host, and the content source's (e.g. `@loom-js/contentful`), to create or update the webhook with the bearer token. A step with no plugin prints the manual instruction with the value filled in.

## Risks / Trade-offs

- [A read outside `visit()` or `resource` is invisible] → Same boundary as settlement and dehydration; documented, and `render.routes` overrides cover it.
- [A data load outside `resource` on a reactive page is never invalidated] → The report lists each reactive route's keys; a route with none is flagged in the report as purged only by deploy.
- [A source function maps an event to too few keys] → Pages stay stale until the next deploy; docs show mapping by entry ID inside the key, and `loom serve` tests the mapping locally.
- [A leaked source secret allows purge floods] → It only purges, which costs re-renders, never data; it reaches only that source's endpoint, and rotating that one secret closes it.
- [Bundling linkedom into the handler adds cold-start size] → Measured in tasks; only builds with server or reactive paths emit a handler.

## Migration Plan

- Apps: switch `prerenderRoute` to `renderPage(App(), { window, url, request })`. Apps that don't switch keep today's output.
- `apps/loom`: switch the entry; the report shows every route `static` (no `changeSources` export), no handler, deploy unchanged. Reactive docs land with the Vercel adapter.
- Rollback: revert the changesets; an all-static build is byte-identical to today apart from `server/manifest.json`.
