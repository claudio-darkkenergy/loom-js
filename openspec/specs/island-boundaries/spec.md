# island-boundaries Specification

## Purpose

Defines how a loom server render finds the subtrees that need JS in the browser (islands): the interactivity signals core records per component instance, how boundaries are resolved and lifted, the `island` component option, and what `renderPage` reports about each island.

## Requirements

### Requirement: Interactivity signals are recorded per instance

During a server render, core SHALL record an interactivity signal against a component instance when its own template has an event binding (a `config.events` attribute or `$on`) with a handler, when it registers an `onMounted` or `onUnmounted` handler, or when it subscribes (through an effect or `bind`) to an activity created with `activity()`. Subscriptions to activities the instance owns (created through its `own`), router activities (location and route values) and `lazyImport` activities, and `resource` reads, SHALL NOT be signals. Each signal SHALL name its kind (`event:<name>`, `mounted`, `unmounted`, `activity`).

#### Scenario: Event binding

- **WHEN** `SearchTrigger`'s template binds `$click`
- **THEN** `SearchTrigger` has the signal `event:click`

#### Scenario: Static content

- **WHEN** `TopicBody` renders resource data with no event binding, lifecycle handler or `activity()` subscription
- **THEN** `TopicBody` has no signals

#### Scenario: Owned data activity is not a signal

- **WHEN** `TopicBody` renders the effect of `own(() => activity(…))`, whose transform reads `resource('page:a', …)` and which `onCreated` updates
- **THEN** `TopicBody` has no signals

#### Scenario: Module-scope activity is a signal

- **WHEN** `Clock` renders the effect of a module-scope `activity()` a timer updates
- **THEN** `Clock` has the signal `activity`

#### Scenario: Route value is not a signal

- **WHEN** `DocsNav` renders through `routeEffect` and binds no events
- **THEN** `DocsNav` has no signals

### Requirement: Island boundaries follow the signals

An instance SHALL be an island boundary when it has a signal of its own, and no ancestor is a boundary. Descendants of a boundary SHALL belong to its island. A signal on the app's root instance SHALL make the whole app interactive, with no islands.

#### Scenario: Outermost interactive instance

- **WHEN** `Header` binds `$click` and contains `ThemeToggle`, which also binds `$click`
- **THEN** the render has one island, at `Header`

#### Scenario: Interactive root

- **WHEN** the app's root component subscribes to an `activity()`
- **THEN** the render has no islands and the app is interactive

### Requirement: Props that can't be serialized lift the boundary

An island's props SHALL be serializable: JSON values, plus `children` whose instances have no signals. When a boundary's props include a function, an activity, or `children` containing an instance with a signal, the boundary SHALL move to its parent instance, and lifting SHALL repeat until the props serialize or the parent is the app root. A boundary whose component has no source key SHALL lift the same way.

#### Scenario: Shared activity merges siblings

- **WHEN** `Layout` creates an activity and passes it to sibling islands `FilterBar` and `ResultsList`
- **THEN** the render has one island, at `Layout`

#### Scenario: Callback prop

- **WHEN** `Page` passes `onSelect` to `Picker`, which binds `$click`
- **THEN** the island is at `Page`

#### Scenario: Markup children stay

- **WHEN** `Disclosure` binds `$click` and receives static paragraphs as `children`
- **THEN** `Disclosure` is the island and its children are not separate islands

### Requirement: The island component option overrides inference

`component(template, options)` SHALL accept `island?: boolean`. `island: true` SHALL make every instance a boundary whether or not it has a signal. `island: false` SHALL keep the instance from being a boundary, and its signals SHALL count as signals of its parent instance. Lifting (props or source key) SHALL still apply to a forced boundary.

#### Scenario: Forced island

- **WHEN** `Chart` has `island: true` and draws into a canvas from `onRendered`
- **THEN** `Chart` is an island although it has no signal

#### Scenario: Opted-out instance

- **WHEN** `Tooltip` has `island: false`, binds `$mouseenter`, and its parent `Glossary` has no signal of its own
- **THEN** `Glossary` is the island

### Requirement: renderPage reports islands

`renderPage` SHALL accept `islands?: boolean`, alongside `holes`. With `islands: true`, `html` SHALL delimit each island's markup with boundary comments carrying its id and serialized props, and SHALL delimit each adopted `children` placement inside it. The output SHALL include `islands`: one entry per island in document order with `id`, `component`, `source`, `signals` and the resource keys read inside it. Ids SHALL follow the hole id scheme (`ThemeToggle-0`). With `islands: true` and an interactive root, the output SHALL have an empty `islands` and `interactiveRoot` naming the root's signals. Without the option, `html` SHALL contain no island comments.

#### Scenario: Marked output

- **WHEN** a page with one island at `ThemeToggle` (prop `initial: 'dark'`) renders with `islands: true`
- **THEN** `html` wraps `ThemeToggle`'s markup in boundary comments naming `ThemeToggle-0` with `{"initial":"dark"}`, and `islands` has one entry with its source key and `event:click`

#### Scenario: Unmarked by default

- **WHEN** the same page renders without the option
- **THEN** `html` matches today's output byte for byte
