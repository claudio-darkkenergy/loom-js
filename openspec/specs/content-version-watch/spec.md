# content-version-watch Specification

## Purpose

Lets a page that is open in a browser find out that the server now serves newer content for it, so the app can offer a reload. The framework reports the change; the app decides what to show.

## Requirements

### Requirement: Reactive responses carry a content version

Every reactive page response and shared fragment response SHALL carry a `Loom-Version` header computed from the values of the resources its render read outside holes. Equal values SHALL give the same version in every render and every build; a change to any of them SHALL give a different one. `static`, `server` and `client` responses SHALL carry no version.

#### Scenario: Same content, same version

- **WHEN** a reactive route is purged and renders again with unchanged resource values
- **THEN** the new response's `Loom-Version` equals the old one

#### Scenario: Changed content, new version

- **WHEN** a resource a reactive route read changes and the route renders again
- **THEN** the response's `Loom-Version` differs from the previous one

#### Scenario: Private output has no version

- **WHEN** a `server` route or a private fragment is requested
- **THEN** the response has no `Loom-Version` header

### Requirement: A reactive document names its own version

A reactive page's HTML SHALL carry the same version as its `Loom-Version` header, readable by the client before it hydrates. A document without a version SHALL be treated as not watchable.

#### Scenario: Version in the document

- **WHEN** a reactive page is loaded
- **THEN** the version the client reads from the document equals the response's `Loom-Version`

### Requirement: The client reports a newer version

`@loom-js/core` SHALL provide a watcher that checks the current page's URL and calls the app's callback when the served version differs from the one on screen. It SHALL never change the page itself, and SHALL call back once per new version.

#### Scenario: A publish reaches an open tab

- **WHEN** a page is open, its content changes and the purge completes, and the watcher's next check gets the new render
- **THEN** the callback runs once with the new version, and the page content is unchanged

#### Scenario: Same version again

- **WHEN** later checks keep returning the version already reported
- **THEN** the callback does not run again

### Requirement: Checks run only while the page is visible

The watcher SHALL check when the page becomes visible and at a configurable interval while it stays visible, and SHALL make no requests while the page is hidden. Stopping the watcher SHALL end all checks.

#### Scenario: Hidden tab

- **WHEN** the page is hidden for longer than the interval
- **THEN** no check is made until it becomes visible, and then one check runs at once

#### Scenario: Stopped

- **WHEN** the app stops the watcher
- **THEN** no further requests are made

### Requirement: Checks are served from the shared cache

A check SHALL ask for headers only, at the page's own URL, without credentials, so the CDN answers it from the same cache entry the page is served from.

#### Scenario: Cached check

- **WHEN** a check runs against a reactive page held in the CDN cache
- **THEN** it is answered from the cache and no render runs

### Requirement: Navigation starts a new baseline

After a client-side navigation, the watcher SHALL take the first version served for the new URL as that view's baseline, and SHALL stop checking while the current URL has no version.

#### Scenario: Navigating to another topic

- **WHEN** the reader navigates in the app from one reactive page to another
- **THEN** the first check for the new URL sets its baseline without a callback

#### Scenario: Navigating to a static page

- **WHEN** the reader navigates to a page whose response has no version
- **THEN** the watcher makes no further checks until a versioned URL is current
