# Design

## Context

- `loom build` writes public files to `outDir`, plus `server/manifest.json` and, when a path renders on request, `server/handler.js`: one self-contained ES module whose default export has `fetch(request)`.
- `loom serve` (`packages/build/src/serve.ts`) is the reference host: a file if there is one, then the handler, then `shell.html`. A route that isn't `static` has no `index.html`, so files never shadow it.
- The handler sets `Cache-Control: public, max-age=0, s-maxage=31536000` and `Cache-Tag` on reactive pages and shared fragments, at most 64 tags. The changes endpoint returns `{ source, keys, tags, routes }` and purges nothing.
- `emitHandler` bundles `loom.config.ts` into the handler for its `setup` and `meta` hooks. Whatever the config imports goes with it.
- An app without `prerender` has no `server/` directory and no `shell.html`; its root shell is `index.html`.

Vercel facts, from its docs as of December 2026:

| Fact                                                                                                    | Consequence                                         |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| The tag header is `Vercel-Cache-Tag`, up to 128 tags of 256 bytes                                       | Rename the header; our limit of 64 fits             |
| `invalidateByTag(tags)` marks entries stale: the next request gets the old page while a new one renders | Default purge (D4)                                  |
| One call may carry many tags; over the rate limit it throws with `429`                                  | One call per change, and errors are reported        |
| Called outside a Vercel function it silently does nothing                                               | Local tests need a fake                             |
| The cache key includes the deployment and the query string, and the cache is per region                 | A deploy starts empty; no build tag purge is needed |
| `s-maxage` is capped at one year                                                                        | Our value is the maximum                            |

Checked on a preview of a throwaway project (`loom-adapter-spike`, 21 December 2026, CLI 59.16.0, `nodejs24.x`):

| Question                                                  | Answer                                                                                                                                                                                                        |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Does the Node launcher accept `export default { fetch }`? | Yes, with `launcherType: Nodejs`                                                                                                                                                                              |
| Does `request.url` survive a rewrite?                     | Yes: original path, percent-encoding and query                                                                                                                                                                |
| Does `docs/a/index.html` answer `/docs/a`?                | Yes, and `/docs/a/` and `/docs/a?x=1`. No `overrides` needed                                                                                                                                                  |
| Do `Vercel-Cache-Tag` and `invalidateByTag` work?         | Yes: `HIT`, purge, one `STALE` view, then the new page; other tags stay `HIT`. One call took 101 tags                                                                                                         |
| How does `vercel.json` combine with `.vercel/output`?     | `vercel build`, which Git deployments run, merges it. Redirects, headers and `trailingSlash` go before the files. **Rewrites go after the files but before our routes.** `deploy --prebuilt` alone ignores it |
| Which Node does a new project use?                        | 26.x, which CLI 59.16.0 refuses to build with. The project needs 24.x                                                                                                                                         |

The finished adapter, on a second preview of the same project (the `render-app` fixture plus a client route inside `/docs/*`):

- 23 requests answered as `loom serve` answers them: status, body, content type and cache headers. The CDN strips `s-maxage` from what visitors see, and previews get Vercel's toolbar script appended to HTML files.
- `/docs/fresh` went `MISS` then `HIT` with the same render.
- A change to `page:a` returned 200. `/docs/a` was `STALE` once, then a new render; `/docs/b` stayed `HIT` on its old render.
- The private fragment answered `ann` and `bob` with their own content, `private, no-store`, never from the cache.
- Hashed chunks were `immutable`, `spa.js` was not, and `/static/js/prerender.js` got the root shell.

## Goals / Non-Goals

**Goals:**

- One config line deploys any loom build to Vercel with the behavior `loom serve` shows locally.
- A second host needs a new package, not a change to `@loom-js/build`.

**Non-Goals:**

- Migrating the docs site, `loom setup changes`, and `--adapter` in create.
- Incremental Static Regeneration, Edge runtime, Routing Middleware, image optimization, streaming.
- Custom redirects and headers in the adapter. Apps keep those where they have them today.

## Decisions

### D1. An adapter is an object with a name and one function

```ts
export interface Adapter {
    name: string;
    /** The stitch modes the host can serve. */
    stitch: readonly StitchMode[];
    adapt: (context: AdapterContext) => void | Promise<void>;
}

export interface AdapterContext {
    root: string;
    outDir: string;
    /** Public files, relative to `outDir`. */
    files: readonly PublicFile[]; // { path, immutable }
    /** Absent for an app without `prerender`. */
    manifest?: RenderManifest;
    /** `server/handler.js`, when a path renders on request. */
    handlerFile?: string;
    /** The shell unknown paths get, relative to `outDir`. */
    fallbackShell: string;
    /** Bundles one module for Node, dependencies included. */
    bundle: (options: {
        contents: string;
        outFile: string;
        resolveDir: string;
    }) => Promise<void>;
}
```

The build checks `stitch` before it bundles anything, so a wrong setting fails in a second rather than after a render. `files` leaves out `server/` and the prerender entry, so no adapter can publish them by accident. `immutable` is true for names ending in esbuild's content hash, which replaces the hand-written chunk-name list in `apps/loom/vercel.json`.

The adapter runs at the end of `build()` and after `loom prerender`, in production only. It doesn't run in development builds, `loom dev` or `loom serve`.

- Alternative: a `loom adapt` command. It's a second step to forget in the host's build command.

### D2. Importing an adapter in the config must stay cheap

The config is bundled into `server/handler.js`, so an adapter's main module is too. It may import only Node builtins. Bundling goes through `context.bundle`, and the runtime wrapper with `@vercel/functions` is a separate file in the package that only the emitted function includes. A test builds an app with the adapter and asserts the handler contains neither `esbuild` nor `@vercel/functions`.

- Alternative: stub `config.adapter`'s module while bundling the handler. The build would have to guess which import it came from.

### D3. One function, routed after files

```
request ─► file? ─► render path / fragment / changes? ─► _loom function ─► handler.js
              │                    │ no
              ▼                    ▼
          served              shell.html (200)
```

`.vercel/output/`:

```
config.json                       version 3, routes, overrides if needed
static/**                         the public files
functions/_loom.func/             .vc-config.json, index.mjs (wrapper and handler, bundled)
```

One bundled file, not a wrapper beside a copied `handler.js`: that file is an ES module, and `.js` would need a `package.json` next to it to load as one.

Routes, in order: immutable cache headers for hashed files (`continue: true`), `handle: filesystem`, `/_loom/changes/*` and `/_loom/fragment/*`, each enumerated route that isn't `static`, each pattern from longest to shortest, then the root shell. `client` routes and patterns go to the shell, so one inside a broader `reactive` pattern isn't sent to a handler that would return 404. The matching rules are `matchRule`'s, and paths are escaped before they become regular expressions.

- Alternative: one function per route. The same bundle many times over, with more cold starts.

### D4. The wrapper translates headers and purges

The wrapper calls the handler and changes two things. A `Cache-Tag` header becomes `Vercel-Cache-Tag`. A 200 from `/_loom/changes/<source>` calls `invalidateByTag(tags)` once before answering, and returns the same JSON. If the purge throws, the response is 502 with `Cache-Control: no-store`, so the sender sees a failure and can retry. A change with no tags doesn't call Vercel.

Invalidation is Vercel's recommended form: nobody waits for a render, and a busy site doesn't send every visitor to the function at once. The cost is that the first view after a publish is the old page.

- Alternative: `dangerouslyDeleteByTag`. The first view is fresh but waits for a render, and simultaneous visitors all trigger one.

### D5. CDN caching by headers, not ISR

The handler already sets the headers Vercel's CDN honors, and they work for pattern paths, fragments and query strings. ISR would add durable storage across regions and collapse simultaneous renders, but it needs a config file per route, drops the query string unless listed, and hides response headers. If regional misses turn out to cost too much, ISR can be added for enumerated reactive routes without changing the contract.

## Risks / Trade-offs

- [An app's `vercel.json` rewrites run before the adapter's routes, so a leftover `/(.*)` → `/shell.html` answers every server and reactive path with the empty shell] → Documented: remove `rewrites` when adding the adapter. Redirects and headers can stay.
- [A CMS webhook can arrive before the CMS's own CDN serves the new content, so the re-render caches the old page with nothing left to purge it] → Documented with the fix: have the source read uncached content for reactive renders. Proving it against Contentful belongs to the docs-site change.
- [The purge API does nothing outside Vercel, so a local test can pass without purging] → Unit tests inject a fake; the real purge is checked on the preview.
- [The local router in tests could differ from Vercel's] → It implements only the rules the adapter emits, and the preview repeats the same request list.

## Migration Plan

Additive: a config without `adapter` builds exactly as before. Rollback is removing the line. First publish of the new package is by hand from the maintainer's npm account, then trusted publishing.
