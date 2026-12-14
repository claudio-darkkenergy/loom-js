# island-hydration Specification

## Purpose

Defines how a page with islands boots in the browser: `hydrateIslands` loads each island's component from a registry, renders it off-DOM, and swaps it into its served range on its own, while markup outside islands stays as served.

## Requirements

### Requirement: hydrateIslands hydrates each island in place

`@loom-js/core` SHALL export `hydrateIslands({ registry, root, globalConfig, maxWait, replayEvents })`. `registry` SHALL map source keys to importers resolving a component. For each island boundary under `root`, it SHALL import the component, call it with the boundary's props, render it off-DOM, and once that island has settled (bounded by `maxWait`), replace exactly the nodes between the island's boundary comments with the rendered nodes. Islands SHALL settle and swap independently. Nodes outside every island SHALL never be replaced, re-rendered or given listeners.

#### Scenario: Static markup untouched

- **WHEN** a page with islands `SearchTrigger-0` and `ThemeToggle-0` hydrates
- **THEN** every node outside the two ranges is the same node object before and after, and both islands respond to clicks

#### Scenario: Independent swaps

- **WHEN** `ThemeToggle-0` settles immediately and `SearchTrigger-0` waits on a lazy import
- **THEN** `ThemeToggle-0` swaps first, without waiting for `SearchTrigger-0`

#### Scenario: Missing registry entry

- **WHEN** an island's source key has no registry entry or its import fails
- **THEN** that island keeps its served markup, a diagnostic names the island and key, and other islands hydrate

### Requirement: Adopted children keep their served nodes

When an island's rendered template places its `children`, the served nodes inside the matching children markers SHALL be moved into the rendered output instead of being rendered again.

#### Scenario: Disclosure children

- **WHEN** `Disclosure-0` hydrates with served paragraphs as children
- **THEN** the paragraph nodes after the swap are the same node objects that were served

### Requirement: Holes stitch before islands hydrate

`hydrateIslands` SHALL stitch and prime holes under `root` exactly as `hydrate` does before hydrating any island, so an island inside a hole hydrates from that visitor's fragment.

#### Scenario: Personalized island

- **WHEN** `AccountMenu` is both a private hole and an island
- **THEN** the island hydrates with the props and state from that visitor's fragment

### Requirement: Island pages navigate by document

After `hydrateIslands` starts without an `upgrade` option, the window's router SHALL be in document mode: `route()` SHALL navigate with a full document load, whatever the target.

#### Scenario: Island calls route

- **WHEN** an island's click handler calls `route(event, { href: '/docs/b' })` on an island page started without `upgrade`
- **THEN** the browser loads `/docs/b` as a document

### Requirement: Event replay is per island

With `replayEvents`, interactions captured during the settle window SHALL replay after the swap of the island whose range contained their target. Interactions outside every island SHALL be dropped.

#### Scenario: Early click on an island

- **WHEN** a visitor clicks `ThemeToggle-0` before it swaps and `replayEvents` includes `click`
- **THEN** the click is dispatched to the hydrated toggle after its swap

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
