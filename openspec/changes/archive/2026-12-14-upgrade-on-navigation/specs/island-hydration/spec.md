## MODIFIED Requirements

### Requirement: Island pages navigate by document

After `hydrateIslands` starts without an `upgrade` option, the window's router SHALL be in document mode: `route()` SHALL navigate with a full document load, whatever the target.

#### Scenario: Island calls route

- **WHEN** an island's click handler calls `route(event, { href: '/docs/b' })` on an island page started without `upgrade`
- **THEN** the browser loads `/docs/b` as a document

## ADDED Requirements

### Requirement: Island pages upgrade to the app on navigation

When `hydrateIslands` is given `upgrade: { entry, documentRoutes }`, the first navigation to a same-origin path outside `documentRoutes` SHALL push that URL and import `entry` instead of loading a document. The app SHALL render the target route and swap it in, and the islands SHALL stay interactive until the swap. Afterwards navigation SHALL be the app's SPA navigation.

#### Scenario: Link click upgrades

- **WHEN** a visitor clicks a plain `<a href="/docs/routing">` in static markup on an island page whose `documentRoutes` don't cover `/docs/routing`
- **THEN** no document loads, the URL becomes `/docs/routing`, the app entry is imported, and the page shows the app's `/docs/routing` once it settles

#### Scenario: Island route call upgrades

- **WHEN** an island calls `route(event, { href: '/benchmarks' })` and `/benchmarks` isn't a document route
- **THEN** the page upgrades to the app at `/benchmarks` without a document load

#### Scenario: Back after upgrade

- **WHEN** the visitor goes back after an upgrade from `/`
- **THEN** the app renders `/` client-side, with no document load

### Requirement: Navigations the upgrade leaves to the browser

The upgrade SHALL NOT take a navigation whose target is a document route, another origin, or a link with `target`, `download` or a modifier key. A navigation that starts while an upgrade is pending SHALL load as a document. Each of these SHALL behave exactly as on a page without `upgrade`.

#### Scenario: Document route

- **WHEN** an island page's `documentRoutes` include `/account` and a visitor clicks a link to `/account`
- **THEN** the browser loads `/account` as a document

#### Scenario: Modified click

- **WHEN** a visitor cmd-clicks an eligible link
- **THEN** the browser opens it in a new tab and the page doesn't upgrade

### Requirement: The upgrade falls back to a document load

If the app entry fails to import, or the app has not swapped in within the upgrade's bound (`maxWait`, default 4000 ms), the page SHALL load the target URL as a document, replacing the pushed history entry.

#### Scenario: Entry fails to load

- **WHEN** the app entry's import rejects during an upgrade to `/docs/routing`
- **THEN** the browser loads `/docs/routing` as a document, and the history has one entry for it

### Requirement: The upgrade scrolls like an SPA navigation

After the swap, the upgrade SHALL scroll to the target's fragment when it has one, and to the top otherwise. Going back to the island page's entry SHALL restore its scroll offset.

#### Scenario: Fragment target

- **WHEN** a visitor scrolled halfway down `/` clicks a link to `/docs/routing#create-routes`
- **THEN** after the swap the `create-routes` heading is in view, and going back restores the halfway offset on `/`

### Requirement: The app entry preloads on intent

On an island page with `upgrade`, the first hover, focus or touch on an eligible link SHALL preload the app entry once. The page SHALL NOT fetch the app entry at boot.

#### Scenario: Hover preloads

- **WHEN** a visitor hovers an eligible link on an island page
- **THEN** the page adds one `modulepreload` for the app entry, and a second hover adds none
