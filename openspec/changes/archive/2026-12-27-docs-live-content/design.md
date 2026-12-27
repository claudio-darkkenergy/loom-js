## Context

The docs site (`apps/loom`, Vercel project `loom-js-loom`) is a fully static build: every route is `static (auto)` because the prerender entry exports no `changeSources`. `vercel.json` adds an SPA rewrite, and a Contentful webhook calls a deploy hook on every publish. Client navigation reads topics through `services`' `/api/contentful/graphql`, which the CDN caches for 300 s with a day of `stale-while-revalidate`. The search index and both llms files are written by the `artifacts` hook at build time.

`@loom-js/build` 0.12 already has everything on the server side: reactive routes, `changeSources`, tag-based purging and the `adapter` contract. `@loom-js/adapter-vercel` 0.1.1 deploys it, and purges with `invalidateByTag`: the first request after a purge gets the old page while the new one renders in the background.

The user chose (2026-12-24): every page view stays fast, accepting that one stale view; open tabs get a "page updated, reload" banner; content is never swapped in place.

## Goals / Non-Goals

**Goals:**

- A publish refreshes the affected docs pages, the search index and the llms files without a deploy, and nothing else.
- No visitor waits for a render, including the first visit after a deployment.
- Content cached after a publish is the published content, never the revision before it.
- A tab that is open when its page changes offers a reload.
- The version signal and reactive files are framework features any app with change sources can use.

**Non-Goals:**

- Swapping new content into an open page.
- Push channels (server-sent events, websockets). Checks are polls served from the CDN.
- Version signals for holes. A shared fragment carries a version, but the watcher only checks pages.
- Draft previews. Preview stays a local opt-in.

## Spike results

Checked on a preview of a throwaway project (`loom-live-spike`, 24 December 2026, CLI 69.10.0, `nodejs24.x`), with two prerender paths and one plain function path, all backed by one function:

| Question                                                                | Answer                                                                                                                                                                                                           |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Is a prerender fallback served on the first request?                    | Yes: `PRERENDER` without running the function, then `HIT`.                                                                                                                                                       |
| Can many prerender paths share one function?                            | Yes: each `<path>.func` is a symlink to the one function directory.                                                                                                                                              |
| Does a tag purge reach an edge function's cached response?              | Yes. After `invalidateByTag`, the next request was `STALE`. After `dangerouslyDeleteByTag`, it waited for a fresh response (`REVALIDATED`).                                                                      |
| Does `invalidateByTag` purge a fallback by the tag in `initialHeaders`? | Yes: the next request is `STALE` and starts a render, the one after is the new page. The other path stayed a `HIT` on its fallback.                                                                              |
| Does a re-rendered page keep its tag?                                   | Yes: a second purge of the same tag gave `STALE`, then a newer render.                                                                                                                                           |
| Is `HEAD` answered from the cache?                                      | Yes. On a prerender path `HEAD` shares the `GET` entry, and a `HEAD` that finds it stale starts a `GET` render. On a plain function path `HEAD` and `GET` are cached separately, and one purge marks both stale. |

The finished adapter on a second preview of the same project (build's `render-app` fixture plus a reactive file): `/docs/a` and `/docs/b` answered their first requests from their seeded fallbacks (`PRERENDER`), a `HEAD` shared the entry, `/feed.txt` went to the function and was cached, and a change to `page:a` re-rendered `/docs/a` and `/feed.txt` only. The re-rendered page kept its `Loom-Version`, because its content was unchanged.

The local loop (task 7.6, `loom serve` with Contentful's Management API, version poll and proxy purge stubbed) found three problems, all fixed:

- The docs config read core's `package.json` at its top level, which the bundled handler runs away from `node_modules`. Seeding imports the handler at build, so the build failed before a deploy could.
- `@loom-js/utils`' `request` kept every response for the life of the process, so a warm handler re-rendered a purged page from old content. It gained `memoize: false`, which the server transport uses.
- `loom serve` rendered every `HEAD` and cached none, unlike a CDN; it now answers `HEAD` from the `GET` entry.

## Decisions

### D1. The version is a hash of what the render read

The handler hashes the serialized values of the resources a reactive render read outside its holes (the state envelope's `state`, not its build-varying fields) and sends it as `Loom-Version`. The same value goes into the document as `<meta name="loom-version" content="…">`, so the client can read it before hydrating.

- **Why not a render id or timestamp:** a purge that re-renders identical content would show a banner for nothing. Generous key mapping makes that common.
- **Why not the build's tags:** tags name what a page read, not its values.

### D2. The watcher polls with `HEAD`, from the CDN

A new entry, `@loom-js/core/freshness`, exports `watchVersion({ onNewVersion, interval = 60_000 })` and returns `stop()`. Each check is `fetch(location.href, { method: 'HEAD', credentials: 'omit', cache: 'no-store' })`: the browser skips its own cache, and the CDN answers from the page's cache entry, so a check costs no render. It checks on `visibilitychange` to visible and on the interval while visible, never while hidden.

- When `location.pathname + location.search` differs from the last baseline, the next served version becomes the new baseline without a callback. This needs no coupling to the router.
- A URL whose response has no version is not checked again until the URL changes.
- After a purge, the first check gets the stale page (and starts the background render); a later check gets the new version. One interval of delay is acceptable.
- On Vercel (spike), enumerated pages share one cache entry between `HEAD` and `GET`. A path only a pattern covers, such as a topic published after the deploy, has a separate `HEAD` entry: its first check costs one render, and a purge marks both stale.
- **Alternatives:** server-sent events need a long-lived function per open tab, which serverless hosts bill for and cut off. A separate `/_loom/version` endpoint needs its own cache entry and renders on its own misses.

### D3. Reactive files live under `prerender.files`

```ts
prerender: {
    files: {
        '/llms.txt': async (bundle) => ({
            body: llmsIndex(await bundle.docsSite()),
            keys: ['page-listing:/docs', ...topicKeys],
            type: 'text/plain; charset=utf-8'
        })
    }
}
```

They sit under `prerender` because, like `artifacts`, they call the prerender bundle. Keys are declared, not recorded: a file's function may read content outside `resource()`, and an explicit list is what the purge needs. The build runs each function once (failing on a throw) and records `path`, `type` and `keys` in the manifest. The handler serves them with reactive cache headers. `loom dev` serves them from its hook worker, and `loom serve` caches and purges them like pages. The adapter routes them to the function like reactive paths.

The docs app's `artifacts` hook then has nothing left to write and is removed.

### D4. A deployment's cache is seeded from the build's renders

The probe already renders every enumerated route at build time. The build hands those renders to the adapter (a new `prerendered` field on `AdapterContext`: path, HTML, headers), and the Vercel adapter writes each enumerated reactive route as a prerender function (Build Output API `.prerender-config.json` plus a fallback file, `expiration: false`) backed by the one handler function. The first request on a new deployment gets the fallback at once.

The spike confirmed all three parts: fallbacks serve on the first request, `invalidateByTag` purges them by the `Vercel-Cache-Tag` in `initialHeaders`, and the paths share one function through symlinked `.func` directories. Each prerender config sets `bypassToken` from a random value per build. Paths only a pattern covers stay plain function routes.

### D5. The change source waits for the Delivery API

The Contentful webhook body is the entry with its `sys.revision`, and the `X-Contentful-Topic` header says publish or unpublish. The `contentful` change source polls the Delivery API for that entry once a second, until it returns that revision (publish) or a 404 (unpublish), for at most 20 seconds, which stays under Contentful's 30-second webhook timeout. It then purges the content proxy (D6) and returns the keys.

- On timeout it still reports the keys and logs it. A purge then may re-cache old content, but so would doing nothing, and the log shows it.
- **Why not purge twice on a timer:** it doubles the stale views and still guesses at the lag.

### D6. The proxy is purged by the change source, not a second webhook

`services` tags every delivery response with `Vercel-Cache-Tag: contentful-delivery` and gets `POST /api/contentful/purge`, authorized by `CONTENTFUL_PURGE_SECRET`, which calls `dangerouslyDeleteByTag('contentful-delivery')`. The proxy is deleted rather than invalidated: it serves only in-app navigation, and a stale answer there would show the old topic under a version the banner already treats as current. The cost is one request per cached query waiting for Contentful. Purges only reach the project it runs in, so the docs function cannot purge `services` itself. The change source calls the endpoint after D5's confirmation. A second Contentful webhook could purge the proxy before the Delivery API serves the new revision, and the proxy would re-cache the old one.

### D7. Mapping entries to keys

Each docs page reads two resources: `page-listing:/docs` (the side nav: groups, slugs and titles) and `page-content:/docs:<slug>` (the topic body). They used to be one query; the split lets each change refresh only what reads it, and in-app navigation reuses the listing.

- A topic publish maps to its body key. It also maps to `page-listing:/docs` when its title or slug differs from its previous publish, read from the Management API's snapshots (`CTF_CMA_TOKEN`), or when it has no previous publish. A slug change adds the old slug's key.
- A topic unpublish maps to its body key and the listing. The unpublish webhook carries no fields, so the slug comes from the Management API.
- A `page` publish maps to that page's listing key.
- Other content types and events map to nothing.
- The search index and both llms files declare the listing key and every listed topic's key.

Contentful documents neither the publish payload's format nor the snapshot list's order, so the source reads the entry and its snapshots from the Management API and sorts snapshots by `createdAt` itself. Without `CTF_CMA_TOKEN` the source fails with a 500 and nothing is purged.

### D8. The banner is app code, on pink's `PinkAlert`

`watchVersion` starts in the client bootstrap only. Its callback updates an activity that `PageLayout` renders as a banner, a sticky `PinkAlert` (new in pink, covering Pink's four alert types and five states): "This page has been updated." with Reload (`location.reload()`) and Dismiss. `role="status"` and a polite live region announce it. Dismissing records the version, so only a newer one shows it again. The app owns the wording, the live region and the dismiss state; pink owns the markup.

### D9. Docs routes become reactive by rule

`render.routes: { '/docs/*': 'reactive' }` covers topics published after the deploy. `/` and `/benchmarks` stay `static (auto)`: they read no Contentful resources.

### D10. `vercel.json` keeps redirects only

`rewrites` go (they run before the adapter's routes). The `headers` rule for hashed assets goes too, because the adapter marks hashed files immutable. The `/docs` redirect and `trailingSlash: false` stay.

## Risks / Trade-offs

- **A `HEAD` check on a path only a pattern covers renders once on its own** → one extra render per such path per purge. Topics published after a deploy are covered again by the next deploy's enumeration.
- **One stale view per purge, plus one check interval before the banner** → accepted by the user.
- **The 20-second wait costs function time on every publish** → a few seconds per publish, far less than a deploy.
- **`llms-full.txt` renders every topic** → it renders only after a purge, in the background, while the old file is served.
- **A Management API failure** (or no `CTF_CMA_TOKEN`) → the change answers 500 and nothing is purged, so nothing re-renders from a guess. Republishing the entry tries again.
- **Contentful webhook retries are unverified** → the timeout path reports keys anyway, so a retry is never needed for correctness.

## Migration Plan

1. Release `services`' tag and purge endpoint first: it is inert until called.
2. Release build, core and adapter-vercel.
3. Land the docs app changes. Set `LOOM_CHANGES_SECRET_CONTENTFUL`, `CONTENTFUL_PURGE_SECRET`, `CTF_CMA_TOKEN` and `CTF_SPACE_ID`/`CTF_TOKEN` (runtime) on `loom-js-loom`, `CONTENTFUL_PURGE_SECRET` on `loom-js-services`, and Node 24.x. Deploy.
4. Add the Contentful webhook to `/_loom/changes/contentful`, publish a test edit, and check its log shows 200 and the page refreshes. Then delete the deploy-hook webhook.

**Rollback:** re-add the deploy-hook webhook and revert the docs app's config. The framework features stay; nothing else uses them.

## Open Questions

- **Check interval:** 60 seconds by default. Recommendation: keep it; the user can lower it once the banner is seen in use.
- **Banner wording:** "This page has been updated." / Reload / Dismiss. Recommendation: use it unless the user prefers other copy.
- **Entry name:** `@loom-js/core/freshness` with `watchVersion`. Recommendation: keep it out of the main entry, so apps that don't watch pay nothing.
