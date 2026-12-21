# docs-information-architecture Delta

## MODIFIED Requirements

### Requirement: Side nav lists topics in learning-path order

The docs side nav SHALL present the core content map's topics in the map's order, partitioned contiguously into named concept groups rendered as collapsible sections, followed by the pink content map's topics as one further group, followed by an "API" group holding the API reference's index and pages; the group containing the active topic SHALL render open (including in server-rendered markup), the selected topic SHALL be marked, and trailing utility topics (non-README topics such as `feedback`) SHALL appear within the final core group after the mapped set. Flattening the groups' children SHALL reproduce the core map's exact order, then the pink map's exact order, then the API pages.

#### Scenario: Grouped, ordered listing

- **WHEN** the docs page listing renders
- **THEN** group sections appear in map order, each listing its topics in map order, and flattening the groups yields the core map's topic sequence followed by the pink map's, then the API pages

#### Scenario: Active group open

- **WHEN** a topic route is active
- **THEN** that topic's group renders open with the topic's entry marked selected, and no other entry is marked

#### Scenario: Collapsed groups toggle

- **WHEN** the reader activates a collapsed group's header
- **THEN** the group opens (and can collapse again) without navigation or page reload

#### Scenario: Derived navigation follows the flat order

- **WHEN** prev/next pagination renders for any topic
- **THEN** it follows the flattened listing order, crossing group boundaries — including the boundaries between the last core group, the pink group and the API group — as if the listing were flat

#### Scenario: Links from a nested page

- **WHEN** a reader on `/docs/api/core` activates a topic in the side nav or in previous/next navigation
- **THEN** the app goes to `/docs/<slug>`, not to a path under `/docs/api/`

#### Scenario: Reserved slug

- **WHEN** the Contentful listing has a topic whose slug is `api`
- **THEN** the build fails and says the slug is reserved
