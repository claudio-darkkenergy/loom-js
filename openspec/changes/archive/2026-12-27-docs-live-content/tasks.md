# Tasks

## Working alongside other changes

- **Own worktree:** `../loomjs-docs-live-content` on branch `docs-live-content` from `edge`. Never the main checkout.
- **Ship one at a time:** merge the latest `edge` before shipping. Never push `main` while a Release run is in flight.

## 1. Spike on a throwaway Vercel project

- [x] 1.1 Ask the maintainer before creating a project or deploying. Use a throwaway project, never `loom-js-loom` or `loom-js-services`.
- [x] 1.2 Hand-write a `.vercel/output` with two prerender functions sharing one function, each with a fallback page and a `Vercel-Cache-Tag`. Check: the first request serves the fallback without running the function; `invalidateByTag` purges one path by tag and leaves the other; many prerender paths can share one function.
- [x] 1.3 Check that `HEAD` on a cached function response is answered from the cache with the response's headers, and doesn't start a render.
- [x] 1.4 Record the results in `design.md` (D2, D4). Keep the project for 4.2's preview check, then ask before deleting it.

## 2. Content versions (`@loom-js/build`)

- [x] 2.1 Tests first: reactive page and shared fragment responses carry `Loom-Version`; equal resource values give equal versions across renders and builds; a changed value changes it; `server` responses and private fragments have none; the page's `<meta name="loom-version">` matches the header; `loom serve` passes it through.
- [x] 2.2 Implement it in the handler runtime and the shell injection.

## 3. Reactive files (`@loom-js/build`)

- [x] 3.1 Tests first: `prerender.files` config validation and path collisions; the handler serves each file with its type, reactive cache headers and tags; a throw is a 500 `no-store`; a change lists the file in `routes`; the build runs each once and fails on a throw; the manifest records them; `loom serve` caches and purges them; `loom dev` serves them.
- [x] 3.2 Implement the config, handler, manifest, build step, `loom serve` and `loom dev` support.

## 4. Cache seeding (`@loom-js/build`, `@loom-js/adapter-vercel`)

- [x] 4.1 Tests first: `AdapterContext` carries the enumerated reactive renders; the Vercel output routes reactive files to the function; each enumerated reactive route is a prerender path (symlinked function, fallback and config with its tags and version) whose fallback matches `loom serve`'s response; paths only a pattern covers stay plain function routes. Then check the output on a preview of the spike project.
- [x] 4.2 Implement it.

## 5. Version watcher (`@loom-js/core`)

- [x] 5.1 Tests first (wtr): a newer version calls back once; the same version again doesn't; no requests while hidden, one check on becoming visible; a changed URL sets a new baseline without a callback; an unversioned URL stops checks until the URL changes; `stop()` ends all checks; checks use `HEAD`, omit credentials and skip the browser cache.
- [x] 5.2 Implement `@loom-js/core/freshness` (`watchVersion`), its package export and rollup entry, and `type-check-tests`.

## 6. Content proxy purge (`services`)

- [x] 6.1 Tests first: delivery responses carry `Vercel-Cache-Tag: contentful-delivery`, preview responses don't; `POST /api/contentful/purge` refuses a missing or wrong secret with a 401, and calls the purge once with the tag on success.
- [x] 6.2 Implement both. The endpoint deletes the tag with `dangerouslyDeleteByTag`, imported only by the route module.

## 7. Docs app

- [x] 7.1 Find what each docs page reads for its side nav. It was inside `page-content`; split it into its own `page-listing:/docs` resource.
- [x] 7.2 Tests first: the `contentful` change source maps a topic publish, a title change, a listing publish and an unpublish to D7's keys; it waits for the Delivery API revision (or 404) and times out at 20 seconds with a log; it purges the proxy after confirming and before returning.
- [x] 7.3 Implement `changeSources`, `render.routes`, `adapter: vercel()`, and move the search index and llms files to `prerender.files`. Remove the `artifacts` hook.
- [x] 7.4 Tests first, then the banner: shown on a newer version, Reload reloads, Dismiss hides it until a newer version, announced politely, never on static pages.
- [x] 7.5 `vercel.json`: remove `rewrites` and the hashed-asset `headers` rule; keep the `/docs` redirect and `trailingSlash`.
- [x] 7.6 Run the full loop under `loom serve`: publish a test edit through a stubbed webhook, see only the affected pages and files re-render, and see the banner in an open tab.

## 8. Docs and release

- [x] 8.1 `build-tool` topic: content versions, reactive files, cache seeding on Vercel. A `freshness` section in the relevant core topic for `watchVersion`. Update `docs/content-map.md`.
- [x] 8.2 Update `CLAUDE.md`, `.claude/skills/skill-config.md` and the audit report's module list.
- [x] 8.3 Changesets: build minor, core minor, adapter-vercel minor; create patch if the build range moves. Run `check-release-sync`.
- [x] 8.4 Run every touched package's `test-ci`, core's `test-ci` and `type-check-tests`, all type-checks, `pnpm build`, `format:check` and `openspec validate --strict`.

## 9. Production cut-over

- [x] 9.1 Ask the maintainer before changing `loom-js-loom`, `loom-js-services` or Contentful. Then set the runtime variables and Node 24.x from the Migration Plan.
- [x] 9.2 After the release and deploy, add the Contentful webhook to `/_loom/changes/contentful`, publish a test edit, check the 200 and the refreshed page, then delete the deploy-hook webhook.
- [x] 9.3 At archive: rewrite `app-edge-caching`'s Purpose, which still says publishes trigger rebuilds.
