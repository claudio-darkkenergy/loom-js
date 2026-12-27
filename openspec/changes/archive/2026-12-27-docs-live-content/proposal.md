## Why

A Contentful publish reaches the docs site only through a full rebuild: the webhook fires a Vercel deploy hook, and the change is live minutes later. Every publish is a deploy, and a reader with a page open never learns the page changed. The build tool can already render routes on request, cache them at the CDN and purge them on a content change, and `@loom-js/adapter-vercel` 0.1.1 runs that on Vercel. The docs site uses none of it yet.

## What Changes

- **Docs pages refresh on publish.** `apps/loom` deploys with `adapter: vercel()`, exports a `contentful` change source, and its docs routes become `reactive`. The Contentful webhook posts to `/_loom/changes/contentful` instead of the deploy hook. A publish refreshes only the pages that read the changed entry. `/` and `/benchmarks` stay `static`.
- **Every page view stays fast.** Pages are always served from Vercel's cache. After a purge, the first visit still gets the old page while the new one renders in the background (the adapter's current behavior, kept). A new deployment SHALL NOT start with an empty cache: the build's own prerendered pages seed it.
- **Open tabs offer the new version.** Reactive responses carry a content version. A new client API in `@loom-js/core` checks the current page's version while the tab is visible, and calls the app when a newer one is served. The docs app shows a banner, "This page has been updated", with a Reload button. Content is never swapped in place.
- **Renders wait for Contentful's CDN.** A webhook can arrive before Contentful's Delivery API serves the new revision. A page rendered then would be cached old with nothing left to purge it. The change source waits until the Delivery API returns the published revision (or the 404 of an unpublished entry) before it reports keys.
- **The content proxy is purged too.** In-app navigation reads topics through `services`' `/api/contentful/graphql`, cached at the CDN for 5 minutes. Its responses get a cache tag, and a publish purges it, so a reader who reloads and navigates sees the same content.
- **Search index and llms files refresh without a deploy.** `/static/search/index.json`, `/llms.txt` and `/llms-full.txt` are build artifacts today, so a new topic wouldn't appear in them until the next deploy. A new build feature serves non-HTML files from the server handler, cached and purged by the keys they declare.
- **BREAKING (docs site deployment):** `apps/loom/vercel.json` loses its `rewrites` (they run before the adapter's routes), the Contentful deploy webhook is removed, and the `loom-js-loom` Vercel project needs `CTF_SPACE_ID`, `CTF_TOKEN` and `LOOM_CHANGES_SECRET_CONTENTFUL` at runtime.

## Capabilities

### New Capabilities

- `content-version-watch`: reactive responses carry a content version, and a client API reports when the served version of the current page is newer than the one on screen.
- `reactive-files`: non-HTML files the server handler renders on request, cached at the CDN and purged by the resource keys they declare.
- `docs-content-freshness`: how the docs site turns a Contentful publish into refreshed pages, purged proxy responses and the update banner, including the wait for Contentful's CDN.

### Modified Capabilities

- `app-edge-caching`: docs topics are reactive and served through the Vercel adapter. Publishes purge, and no longer trigger a rebuild.
- `content-delivery-performance`: proxy responses are tagged and purged on publish.
- `vercel-deployment`: a deployment's cache starts seeded with the build's prerendered reactive pages.
- `docs-llms-text`: the llms files are served by the handler and refresh on publish.
- `docs-search`: the search index is served by the handler and refreshes on publish.

## Impact

- `packages/build`: content version on reactive responses and in their documents, reactive files (config, handler, manifest, `loom serve`), the `build-tool` docs topic.
- `packages/core`: a new entry for the version watcher, plus its docs.
- `packages/adapter-vercel`: cache seeding for deployments, and routes for reactive files.
- `apps/loom`: `loom.config.ts` (adapter, reactive files), `prerender.entry.ts` (`changeSources`), the update banner, `vercel.json`.
- `services`: a cache tag on proxy responses and an authorized purge endpoint.
- Contentful: the webhook moves from the deploy hook to the change endpoint. Vercel: runtime environment variables on `loom-js-loom` and `loom-js-services`.
- Changesets: build minor, core minor, adapter-vercel minor; create patch if the build range moves.
