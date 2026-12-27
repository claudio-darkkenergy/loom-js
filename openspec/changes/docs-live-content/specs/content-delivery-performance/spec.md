## MODIFIED Requirements

### Requirement: Content proxy responses are edge-cacheable

The `/api/contentful/graphql` proxy SHALL mark non-preview content responses as cacheable by the CDN (`s-maxage` with `stale-while-revalidate`) so repeat reads of the same content are served from the edge without an origin→Contentful round trip. Each such response SHALL carry a cache tag shared by all delivery responses, and an authorized purge request SHALL remove every response carrying that tag from the cache, so the next request waits for Contentful instead of receiving the old response. Preview responses SHALL NOT be cacheable.

#### Scenario: Repeat content read is served from cache

- **WHEN** two identical non-preview content requests arrive within the cache window
- **THEN** the second is served from the CDN cache without contacting Contentful

#### Scenario: Preview responses bypass the cache

- **WHEN** a preview-mode content request is handled
- **THEN** the response carries no CDN cache directive and is fetched fresh from Contentful

#### Scenario: Purge after a publish

- **WHEN** an authorized purge request is accepted
- **THEN** the next identical content request is answered with content fetched from Contentful after the purge

#### Scenario: Unauthorized purge

- **WHEN** a purge request has no valid secret
- **THEN** it is refused with a 401 and nothing is purged
