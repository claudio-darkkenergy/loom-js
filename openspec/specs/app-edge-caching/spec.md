# app-edge-caching Specification

## Purpose

Defines the loom app's serving contract: static routes are CDN-served files with unknown paths falling back to the SPA shell, cache lifetimes match asset mutability (immutable hashed assets, per-deploy HTML), and docs topics are reactive routes cached at the edge and re-rendered by tag when Contentful publishes, through the `contentful` change source.

Established by the `server-first-loom-app` change (2026-09-15). The `docs-live-content` change replaced the webhook → deploy-hook rebuild with per-route regeneration.

## Requirements

### Requirement: Cache lifetimes match asset mutability

Hashed JS/CSS assets SHALL be immutable-cacheable, including the `benchmarks` route chunk prefix; prerendered HTML SHALL be cached at the edge until the next deploy invalidates it. HTML SHALL NOT be cached in a way a deploy cannot invalidate. `static/bench/latest.json` is unhashed and SHALL NOT be immutable-cacheable.

#### Scenario: Deploy refreshes HTML

- **WHEN** a new deploy completes
- **THEN** subsequent requests receive the new prerendered HTML, while unchanged hashed assets may continue serving from cache

#### Scenario: Benchmarks chunk is immutable

- **WHEN** the `benchmarks-<hash>.js` route chunk is requested
- **THEN** the response carries `Cache-Control: public, max-age=31536000, immutable`

#### Scenario: Results file refreshes with a deploy

- **WHEN** a deploy ships new bench results
- **THEN** a request for `/static/bench/latest.json` after the deploy returns the new values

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
