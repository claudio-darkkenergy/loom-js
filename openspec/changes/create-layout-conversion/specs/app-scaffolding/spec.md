# app-scaffolding Delta

## MODIFIED Requirements

### Requirement: The target directory is never clobbered

When scaffolding, the CLI SHALL refuse a target directory that exists and is not empty, exiting non-zero without writing any file. A directory holding only `.git` SHALL count as empty. `--convert` works on an existing app and follows its own safety rules.

#### Scenario: Non-empty target

- **WHEN** the target directory contains `index.html` and `--convert` is not passed
- **THEN** the CLI prints an error naming the directory, writes nothing, and exits 1

#### Scenario: Fresh git checkout

- **WHEN** the target directory contains only `.git/`
- **THEN** the app is scaffolded into it
