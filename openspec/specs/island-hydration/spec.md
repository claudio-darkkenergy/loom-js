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

After `hydrateIslands` starts, the window's router SHALL be in document mode: `route()` SHALL navigate with a full document load, whatever the target.

#### Scenario: Island calls route

- **WHEN** an island's click handler calls `route(event, { href: '/docs/b' })` on an island page
- **THEN** the browser loads `/docs/b` as a document

### Requirement: Event replay is per island

With `replayEvents`, interactions captured during the settle window SHALL replay after the swap of the island whose range contained their target. Interactions outside every island SHALL be dropped.

#### Scenario: Early click on an island

- **WHEN** a visitor clicks `ThemeToggle-0` before it swaps and `replayEvents` includes `click`
- **THEN** the click is dispatched to the hydrated toggle after its swap
