# change-driven-invalidation Specification

## Purpose

Defines how reactive pages stay fresh without timers: each response is tagged with the resources its render read, each named content source maps its events to changed resource keys, and the handler answers with the exact tags a host purges.

## Requirements

### Requirement: Reactive responses are tagged by their own render

A reactive response SHALL carry a `Cache-Tag` header listing one tag per resource key its render recorded, plus one build tag. Tags SHALL be derived deterministically from keys so the same key yields the same tag in every build and from every source, and SHALL contain only header-safe characters.

#### Scenario: Tags follow what was read

- **WHEN** a reactive `/docs/a` render calls `resource('page:a', …)` and `resource('nav:docs', …)`
- **THEN** its `Cache-Tag` contains the tags for `page:a` and `nav:docs` and the build tag, and no others

#### Scenario: Unsafe key characters

- **WHEN** a resource key contains a comma, space or non-ASCII character
- **THEN** its tag contains none of them and is the same in every build

### Requirement: Tag lists stay bounded

When a render's resource keys would exceed 64 tags, the response SHALL tag namespaces instead of keys (the part of each key before its first `:`), and a change to any key SHALL also report its namespace tag.

#### Scenario: Many keys collapse to namespaces

- **WHEN** a reactive page reads 200 `product:<id>` keys
- **THEN** its `Cache-Tag` carries the `product` namespace tag and the build tag, and a change to `product:7` reports both the key tag and the namespace tag

### Requirement: Content sources are named

An optional `changeSources` export of the prerender bundle SHALL map source names to functions `(request) => keys`, each resolving the resource keys one content event changed. Source names SHALL match `[a-z0-9-]+`, and the build SHALL fail naming any source that doesn't. The functions run in the handler, not the build process.

#### Scenario: Two sources

- **WHEN** the bundle exports `changeSources = { contentful, shopify }`
- **THEN** the handler serves `/_loom/changes/contentful` and `/_loom/changes/shopify`, each calling only its own function

#### Scenario: Invalid source name

- **WHEN** `changeSources` has a key `Shop_Data`
- **THEN** the build fails naming `Shop_Data` before any route is rendered

### Requirement: Each source has its own secret

The handler SHALL serve `POST /_loom/changes/<source>` only when `<source>` is in `changeSources` and the environment variable `LOOM_CHANGES_SECRET_<SOURCE>` (the name uppercased, `-` replaced by `_`) is set; otherwise it SHALL return 404. A request without `Authorization: Bearer <secret>` matching that source's secret SHALL get 401 without the source's function running.

#### Scenario: Secret not set

- **WHEN** `LOOM_CHANGES_SECRET_SHOPIFY` is unset and a POST reaches `/_loom/changes/shopify`
- **THEN** the response is 404, and `/_loom/changes/contentful` is unaffected

#### Scenario: Another source's token

- **WHEN** a request to `/_loom/changes/shopify` carries the contentful secret
- **THEN** the response is 401 and no source function runs

#### Scenario: Unknown source

- **WHEN** a POST reaches `/_loom/changes/stripe` and `changeSources` has no `stripe`
- **THEN** the response is 404

### Requirement: The changes response is the purge contract

An authorized changes request SHALL respond 200 with JSON `{ source, keys, tags, routes }`: the source name, the changed keys, the tags to purge, and the enumerated routes whose build-time dependencies include any changed key. It SHALL NOT purge any cache itself.

#### Scenario: Webhook to tags

- **WHEN** `changeSources.contentful` receives a publish webhook for topic `a` and resolves `['page:a', 'nav:docs']`
- **THEN** the response lists those keys, their tags, and every enumerated route that read either key at build

#### Scenario: Sources converge on shared keys

- **WHEN** a page read `page:a` and `product:7`, and `shopify` reports `product:7`
- **THEN** the response's tags include the tag that page carries for `product:7`

#### Scenario: Source function throws

- **WHEN** a source's function throws
- **THEN** the response is 500 and nothing is reported as changed
