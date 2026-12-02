# activity-value-isolation Specification

## Purpose

Defines how an activity stores the values it is given and hands them back: which values are plain and get a shallow copy, which are kept by reference, and that storing a value never throws.

## Requirements

### Requirement: Plain objects and arrays are copied, everything else is kept by reference

An activity SHALL shallow-copy a committed value, and the value returned by `value()`, when the value is an array or a plain object. A plain object SHALL be one whose prototype is `null` or a realm's `Object.prototype`; a null-prototype object SHALL be copied into a new null-prototype object. Every other value — class instances, `Map`, `Set`, `Date`, functions, primitives — SHALL be stored and returned by reference.

#### Scenario: Plain object is isolated

- **WHEN** a plain object is committed and the caller then mutates the object it passed in
- **THEN** the activity's value does not change and subscribed effects are not notified

#### Scenario: Null-prototype dictionary is isolated

- **WHEN** an object created with `Object.create(null)` is committed
- **THEN** `value()` returns a copy with a `null` prototype and the same own properties

#### Scenario: Class instance is kept by reference

- **WHEN** an instance of a user class is committed
- **THEN** `value()` returns that same instance

#### Scenario: Object from another realm is plain

- **WHEN** a plain object created in an iframe's realm is committed
- **THEN** it is copied like a plain object from the current realm

### Requirement: Storing a value never throws

Committing a value, reading it with `value()`, and comparing it for change detection SHALL NOT throw for any value, including module namespace objects, null-prototype objects, and objects with an own `constructor` property.

#### Scenario: Module namespace commits

- **WHEN** an activity is updated with the namespace object returned by a dynamic `import()`
- **THEN** the update succeeds, effects receive an object exposing the module's exports, and no error is raised

#### Scenario: Lazy import resolving a namespace

- **WHEN** `lazyImport(key, () => import('./module'))` resolves
- **THEN** the activity's value is an object exposing the module's exports instead of staying `undefined`

#### Scenario: Own constructor property

- **WHEN** a plain object with an own `constructor` property is committed
- **THEN** it is copied like any other plain object
