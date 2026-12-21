# app-layout-conversion Delta

## ADDED Requirements

### Requirement: --convert changes an existing app's layout

`--convert monorepo` SHALL turn a single app into a workspace with the app at `apps/web`, and `--convert single` the reverse, in the directory given or the current one. It SHALL accept `--task-runner` (with `monorepo`), `--yes`, `--install` and `--no-install`, and reject every other choice flag. It SHALL exit non-zero without changes when the directory holds no loom app, or already has that layout.

#### Scenario: Single to monorepo

- **WHEN** a user runs `--convert monorepo --yes` in a committed default app
- **THEN** the app is at `apps/web`, the root has the workspace, task-runner and formatter files, and `dev`, `build` and `type-check` at the root run the app's

#### Scenario: Scaffold flag

- **WHEN** a user passes `--convert monorepo --tailwind`
- **THEN** the CLI exits 1 naming `--tailwind`, and changes nothing

### Requirement: Converting matches scaffolding

For every combination of scaffold choices, converting an unedited app SHALL produce the files scaffolding that layout would, except the README. Converting there and back SHALL restore every original file.

#### Scenario: Every combination

- **WHEN** each combination is scaffolded as single, converted to monorepo, and compared with the same choices scaffolded as a monorepo
- **THEN** the files are the same apart from the README

#### Scenario: Round trip

- **WHEN** an app is converted to monorepo and then to single
- **THEN** every file equals the original

### Requirement: The user's work survives

Conversion SHALL move files without rewriting their contents, except the package manifests, compiler config, workspace file and ignore lists it must edit. In those it SHALL keep the user's own entries. It SHALL delete no file the user could have written, and SHALL name ignored build output it leaves behind.

#### Scenario: Edited settings

- **WHEN** the app has an added dependency, its own script, `"strict": false` and an extra `.gitignore` line
- **THEN** after converting to monorepo the app has the dependency and script, the base config has `"strict": false`, and the root `.gitignore` has the line

#### Scenario: Environment file

- **WHEN** the app has an ignored `.env.local`
- **THEN** it moves with the app

### Requirement: The plan comes first

The CLI SHALL print what will move, be written and be edited before changing anything, and SHALL go ahead only after a yes or with `--yes`. Without a terminal or `--yes` it SHALL print the plan and exit 1.

#### Scenario: Declined

- **WHEN** the user answers no
- **THEN** nothing changes

#### Scenario: Piped run

- **WHEN** the command runs with stdin closed and no `--yes`
- **THEN** it prints the plan, exits 1 and changes nothing

### Requirement: Git can undo it

Conversion SHALL refuse to start outside a git repository or with uncommitted or untracked files. It SHALL commit nothing, and SHALL print commands that undo it completely, including moved files git ignores.

#### Scenario: Uncommitted changes

- **WHEN** the app has a modified file
- **THEN** the CLI exits 1 asking for a commit first, and changes nothing

### Requirement: It stops when it can't convert cleanly

When anything prevents a clean conversion, the CLI SHALL list every reason and exit 1 without changes. To single, the reasons SHALL include another workspace, content in `packages/`, a `workspace:` dependency, root scripts or dependencies the scaffold didn't write, and a path that exists both at the root and in the app. In either direction they SHALL include a file it can't edit without losing content, such as a `tsconfig.json` with comments.

#### Scenario: A grown monorepo

- **WHEN** a monorepo has a second app and a shared package
- **THEN** `--convert single` exits 1 naming both, and changes nothing
