## ADDED Requirements

### Requirement: Pages are served from the CDN

`/` and `/benchmarks` SHALL be served as static files from the CDN without invoking a function. A `/docs/<slug>` request SHALL be served from the CDN's cache of its reactive render, and SHALL invoke the function only when that entry is missing or purged. No blanket SPA rewrite SHALL apply. Unknown paths SHALL still fall back to the SPA shell.

#### Scenario: Topic served from the cache

- **WHEN** a published topic URL is requested in production a second time
- **THEN** the response is that topic's rendered HTML (content in the body) served from the CDN cache, not the empty SPA shell

#### Scenario: Benchmarks served statically

- **WHEN** `/benchmarks` is requested in production
- **THEN** the response is the prerendered benchmarks HTML with the measured values in the body, not the SPA shell

#### Scenario: Unknown path falls back

- **WHEN** a path with no prerendered file and no matching render rule is requested
- **THEN** the SPA-fallback shell is served and the client router resolves it

## REMOVED Requirements

### Requirement: Prerendered routes are served as CDN static output

**Reason**: Docs topics are no longer static files; they are reactive renders cached at the CDN.
**Migration**: Replaced by "Pages are served from the CDN" in this capability.

### Requirement: Content publishes trigger a rebuild

**Reason**: A publish now purges the affected pages through `/_loom/changes/contentful` instead of rebuilding the site.
**Migration**: See `docs-content-freshness`. Remove the Contentful webhook that calls the Vercel deploy hook, and add one that posts to the change endpoint.
