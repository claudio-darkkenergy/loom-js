# docs-content-freshness Specification

## Purpose

Defines how a Contentful publish reaches the docs site without a deploy: which pages and files refresh, how the site avoids caching content Contentful hasn't served yet, and how readers with a page open are told.

## Requirements

### Requirement: Docs topics are reactive

Every `/docs/<slug>` path SHALL render reactively, including topics published after the deployment. `/` and `/benchmarks` SHALL stay static.

#### Scenario: Topic published after the deploy

- **WHEN** a new topic is published and `/docs/<new-slug>` is requested
- **THEN** the topic's rendered page is served, not the empty shell

### Requirement: A publish refreshes only what it changed

A publish or unpublish SHALL purge the pages and reactive files that read the changed entry, and nothing else. A change to the docs listing, or to a topic's title or slug since its previous publish, SHALL purge every docs page, the search index and both llms files.

#### Scenario: Topic body edited

- **WHEN** an editor publishes a change to the body of topic `a`
- **THEN** `/docs/a`, the search index and both llms files are purged, and other docs pages stay cached

#### Scenario: Topic renamed

- **WHEN** an editor publishes topic `a` with a new title
- **THEN** every docs page, the search index and both llms files are purged

#### Scenario: Topic added to the listing

- **WHEN** the docs page entry is published with a new topic in its listing
- **THEN** every docs page, the search index and both llms files are purged

### Requirement: Keys are reported only once Contentful serves the change

The change source SHALL report keys only after the Delivery API returns the published revision of the changed entry, or a 404 for an unpublished one. If that does not happen within a bounded wait, it SHALL report the keys anyway and log the timeout.

#### Scenario: Delivery API is behind

- **WHEN** the webhook arrives while the Delivery API still returns the previous revision
- **THEN** no purge happens until the new revision is returned

#### Scenario: Wait runs out

- **WHEN** the new revision is not returned within the wait
- **THEN** the keys are reported, the pages are purged, and the timeout is logged

### Requirement: The content proxy is purged before the pages

After the revision is confirmed and before reporting keys, the change source SHALL purge the content proxy's cached responses, so in-app navigation after a reload reads the same content as the reloaded page.

#### Scenario: Reload, then navigate

- **WHEN** a reader reloads a purged page and then navigates in-app to another changed topic
- **THEN** the navigated topic shows the published content

### Requirement: Open pages offer the new version

When the version watcher reports a newer version, the docs site SHALL show a banner saying the page has been updated, with a Reload button that loads the current URL and a way to dismiss it. The page content SHALL NOT change until the reader reloads.

#### Scenario: Reader reloads

- **WHEN** the banner is shown and the reader presses Reload
- **THEN** the current URL loads and shows the published content

#### Scenario: Reader dismisses

- **WHEN** the reader dismisses the banner
- **THEN** it stays hidden until a newer version than the dismissed one is reported

### Requirement: A publish never deploys

Publishing or unpublishing docs content SHALL NOT trigger a deployment.

#### Scenario: Publish

- **WHEN** an editor publishes a docs topic
- **THEN** no new Vercel deployment of the docs site starts
