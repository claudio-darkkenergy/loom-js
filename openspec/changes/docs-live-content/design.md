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
- **Alternatives:** server-sent events need a long-lived function per open tab, which serverless hosts bill for and cut off. A separate `/_loom/version` endpoint needs its own cache entry and renders on its own misses.

### D3. Reactive files live under `prerender.files`

```ts
prerender: {
    files: {
        '/llms.txt': async (bundle) => ({
            body: llmsIndex(await bundle.docsSite()),
            keys: ['docs:listing', ...topicKeys],
            type: 'text/plain; charset=utf-8'
        })
    }
}
```

They sit under `prerender` because, like `artifacts`, they call the prerender bundle. Keys are declared, not recorded: a file's function may read content outside `resource()`, and an explicit list is what the purge needs. The build runs each function once (failing on a throw) and records `path`, `type` and `keys` in the manifest. The handler serves them with reactive cache headers. `loom dev` serves them from its hook worker, and `loom serve` caches and purges them like pages. The adapter routes them to the function like reactive paths.

The docs app's `artifacts` hook then has nothing left to write and is removed.

### D4. A deployment's cache is seeded from the build's renders

The probe already renders every enumerated route at build time. The build hands those renders to the adapter (a new `prerendered` field on `AdapterContext`: path, HTML, headers), and the Vercel adapter writes each enumerated reactive route as a prerender function (Build Output API `.prerender-config.json` plus a fallback file, `expiration: false`) backed by the one handler function. The first request on a new deployment gets the fallback at once.

**Spike first (task 1):** confirm that a prerender function's fallback is served on the first request, that `invalidateByTag` purges it by the tags in its headers, and that many prerender paths can share one function. **If any fails:** keep the plain function routes, and warm the cache after each production deployment instead: a GitHub Actions job on `deployment_status` requests every enumerated route from the manifest. That leaves a short window after a deploy in which a visitor can hit an unwarmed page.

### D5. The change source waits for the Delivery API

The Contentful webhook body is the entry with its `sys.revision`, and the `X-Contentful-Topic` header says publish or unpublish. The `contentful` change source polls the Delivery API for that entry once a second, until it returns that revision (publish) or a 404 (unpublish), for at most 20 seconds, which stays under Contentful's 30-second webhook timeout. It then purges the content proxy (D6) and returns the keys.

- On timeout it still reports the keys and logs it. A purge then may re-cache old content, but so would doing nothing, and the log shows it.
- **Why not purge twice on a timer:** it doubles the stale views and still guesses at the lag.

### D6. The proxy is purged by the change source, not a second webhook

`services` tags every delivery response with `Vercel-Cache-Tag: contentful-delivery` and gets `POST /api/contentful/purge`, authorized by `CONTENTFUL_PURGE_SECRET`, which calls `invalidateByTag('contentful-delivery')`. `invalidateByTag` only reaches the project it runs in, so the docs function cannot purge `services` itself. The change source calls the endpoint after D5's confirmation. A second Contentful webhook could purge the proxy before the Delivery API serves the new revision, and the proxy would re-cache the old one.

### D7. Mapping entries to keys

- A topic entry maps to `page-content:docs:<slug>`.
- The `/docs` page entry (the listing, `1voqtWKFf2dQZWLfpnOYgd`) maps to a new `docs:listing` key plus every topic key.
- A topic publish whose title differs from the listing's current title also maps to `docs:listing`, because the side nav shows titles.
- Every docs page reads `docs:listing` through its nav. Task 4.1 checks whether the nav is already inside `page-content`, and adds the key if not.
- The search index and `llms-full.txt` declare `docs:listing` and every topic key. `llms.txt` declares `docs:listing` and every topic key too, because it carries each topic's lead.

### D8. The banner is app code, on pink's sticky alert

`watchVersion` starts in the client bootstrap only. Its callback updates an activity that `PageLayout` renders as a banner with pink's `alert-sticky` styles: "This page has been updated." with Reload (`location.reload()`) and Dismiss. `role="status"` and a polite live region announce it. Dismissing records the version, so only a newer one shows it again. A pink component for it waits until a second app needs one.

### D9. Docs routes become reactive by rule

`render.routes: { '/docs/*': 'reactive' }` covers topics published after the deploy. `/` and `/benchmarks` stay `static (auto)`: they read no Contentful resources.

### D10. `vercel.json` keeps redirects only

`rewrites` go (they run before the adapter's routes). The `headers` rule for hashed assets goes too, because the adapter marks hashed files immutable. The `/docs` redirect and `trailingSlash: false` stay.

## Risks / Trade-offs

- **Prerender functions may not purge by tag** → D4's warm-up fallback. Decided by the spike before any adapter code.
- **`HEAD` may not be served from Vercel's cache** → spike in task 1. Fallback: a `GET` with the same options, which still costs no render on a hit.
- **One stale view per purge, plus one check interval before the banner** → accepted by the user.
- **The 20-second wait costs function time on every publish** → a few seconds per publish, far less than a deploy.
- **`llms-full.txt` renders every topic** → it renders only after a purge, in the background, while the old file is served.
- **A title comparison that fails to fetch** → map to `docs:listing` anyway. Over-purging costs one background render per page.
- **Contentful webhook retries are unverified** → the timeout path reports keys anyway, so a retry is never needed for correctness.

## Migration Plan

1. Release `services`' tag and purge endpoint first: it is inert until called.
2. Release build, core and adapter-vercel.
3. Land the docs app changes. Set `LOOM_CHANGES_SECRET_CONTENTFUL`, `CONTENTFUL_PURGE_SECRET` and `CTF_SPACE_ID`/`CTF_TOKEN` (runtime) on `loom-js-loom`, `CONTENTFUL_PURGE_SECRET` on `loom-js-services`, and Node 24.x. Deploy.
4. Add the Contentful webhook to `/_loom/changes/contentful`, publish a test edit, and check its log shows 200 and the page refreshes. Then delete the deploy-hook webhook.

**Rollback:** re-add the deploy-hook webhook and revert the docs app's config. The framework features stay; nothing else uses them.

## Open Questions

- **Check interval:** 60 seconds by default. Recommendation: keep it; the user can lower it once the banner is seen in use.
- **Banner wording:** "This page has been updated." / Reload / Dismiss. Recommendation: use it unless the user prefers other copy.
- **Entry name:** `@loom-js/core/freshness` with `watchVersion`. Recommendation: keep it out of the main entry, so apps that don't watch pay nothing.
