# reactive-files Specification

## Purpose

Lets an app serve generated non-HTML files, such as a search index, a feed or `llms.txt`, that refresh when their content changes instead of on the next deploy.

## Requirements

### Requirement: The config declares reactive files

The build config SHALL accept reactive files: each an exact path with a function that returns the body, its content type and the resource keys it depends on. A path that is also a route, a pattern or a public file SHALL fail the build, naming it.

#### Scenario: Colliding path

- **WHEN** a reactive file's path equals a file copied from `publicDir`
- **THEN** the build fails and names the path

### Requirement: The handler serves reactive files on request

The server handler SHALL answer a reactive file's path by running its function, with the declared content type, reactive cache headers and a `Cache-Tag` for the declared keys plus the build tag. A function that throws SHALL give a 500 with `no-store`. Reactive files SHALL never be written to the build as files.

#### Scenario: Served with tags

- **WHEN** `/llms.txt` is declared with the keys `page-listing:/docs` and `page:a` and is requested
- **THEN** the response has the declared content type, `public, max-age=0, s-maxage=31536000`, and the tags of both keys plus the build tag

#### Scenario: Function throws

- **WHEN** a reactive file's function throws
- **THEN** the response is a 500 with `Cache-Control: no-store`

### Requirement: A change purges the files that declared its keys

A changes response SHALL include the tags of every reactive file that declared a changed key, and list the file's path in `routes`.

#### Scenario: Topic published

- **WHEN** a change reports `page:a`
- **THEN** the response's `routes` include every reactive file that declared `page:a`

### Requirement: Every production build renders each file once

A production build SHALL run each reactive file's function once, and fail with the path and the error if it throws. The manifest SHALL record each file's path, content type and keys.

#### Scenario: Broken file fails the build

- **WHEN** a reactive file's function throws during the build
- **THEN** the build fails and names the path

### Requirement: Dev and serve answer reactive files

`loom dev` SHALL serve each reactive file from its function, and `loom serve` SHALL cache and purge it like a reactive page.

#### Scenario: Local purge

- **WHEN** `loom serve` holds `/llms.txt` and an authorized change reports one of its keys
- **THEN** the next request renders it again
