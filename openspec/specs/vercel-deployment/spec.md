# vercel-deployment Specification

## Purpose

What `@loom-js/adapter-vercel` writes to `.vercel/output`, and how the deployed function serves and purges pages.

## Requirements

### Requirement: The adapter writes a deployable Vercel output

`@loom-js/adapter-vercel` SHALL export `vercel()`, an adapter that replaces `<root>/.vercel/output` with a Build Output API version 3 directory holding the build's public files. It SHALL leave the rest of `.vercel` alone. It SHALL emit one Node function when the build has a handler, and none otherwise.

#### Scenario: Static app

- **WHEN** every route is `static` with no holes
- **THEN** `.vercel/output` has the public files and `config.json`, and no `functions` directory

#### Scenario: Linked project is kept

- **WHEN** `.vercel/project.json` exists and the adapter runs twice
- **THEN** the file is unchanged, and `.vercel/output` holds only the second build

### Requirement: Requests route as in loom serve

A deployment SHALL answer each request from the same source `loom serve` does: a public file, else the handler for server and reactive paths, fragments and change requests, else the root shell with status 200.

#### Scenario: Mixed modes

- **WHEN** a build has static `/`, reactive `/docs/a`, a reactive pattern `/docs/*`, server `/account` and client `/editor`
- **THEN** `/` is its file, `/docs/a`, `/docs/new` and `/account` come from the function, and `/editor` and `/unknown` get the root shell

#### Scenario: Client route inside a reactive pattern

- **WHEN** `/docs/*` is `reactive` and `/docs/editor` is `client`
- **THEN** `/docs/editor` gets the root shell, not a 404

#### Scenario: Query string

- **WHEN** `/account?tab=billing` is requested
- **THEN** the handler receives a request whose URL has that path and query

### Requirement: Cache behavior follows the render mode

Reactive pages and shared fragments SHALL be cached at Vercel's CDN with their tags in `Vercel-Cache-Tag`. Server pages and private fragments SHALL never be cached. Files with a content hash in their name SHALL be served with `Cache-Control: public, max-age=31536000, immutable`, and no other file SHALL be.

#### Scenario: Reactive page is cached

- **WHEN** a reactive page is requested twice in one region
- **THEN** the second response comes from the CDN without running the function

#### Scenario: Private fragment

- **WHEN** two visitors with different cookies request the same private fragment
- **THEN** each gets their own content, and neither response is cached

### Requirement: A content change purges its tags

An authorized `POST /_loom/changes/<source>` SHALL invalidate the tags it reports in the current environment, in one call, before it responds with the handler's JSON. An unauthorized, unknown or failed change SHALL purge nothing. When the purge fails, the response SHALL be 502 with `Cache-Control: no-store`.

#### Scenario: Publish refreshes only dependents

- **WHEN** `/docs/a` and `/docs/b` are cached and a change reports the tag of `page:a`
- **THEN** `/docs/a` shows the new content by its second request, and `/docs/b` is still served from the cache

#### Scenario: Wrong secret

- **WHEN** a change request carries another source's secret
- **THEN** the response is 401 and nothing is purged

#### Scenario: Purge rejected

- **WHEN** Vercel rejects the purge with a rate-limit error
- **THEN** the sender gets a 502, and the error is logged without the secret

### Requirement: A deployment starts with a seeded cache

A deployment SHALL serve each enumerated reactive route from the build's prerendered render on its first request, without waiting for a render, and SHALL purge and re-render it on a content change as any other cached reactive response.

#### Scenario: First visit after a deploy

- **WHEN** an enumerated reactive route is requested for the first time on a new deployment
- **THEN** the build's rendered page is served without the function rendering it

#### Scenario: Seeded page purged

- **WHEN** a change reports a key the seeded page read
- **THEN** a later request gets a page rendered after the change
