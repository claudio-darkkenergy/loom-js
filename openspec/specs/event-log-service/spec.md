# event-log-service Specification

## Purpose

What `/api/log` accepts, what it stores, and how it answers.

## Requirements

### Requirement: JSON events are stored

`POST /api/log` SHALL store a JSON event whether the platform delivers the body parsed or as a string. The stored entry SHALL be one JSON line `{ timestamp, data }`, appended to the day's file at `<prefix>/<YYYY-MM-DD>.jsonl` in UTC, and the response SHALL be 200. The day's file SHALL be stored with content type `application/x-ndjson`.

#### Scenario: Event from track()

- **WHEN** `track()` posts an event with content type `application/json`
- **THEN** the response is 200, and the day's file gains one line holding the event

#### Scenario: First event of the day

- **WHEN** the day's file doesn't exist
- **THEN** it is created with that one line, as `application/x-ndjson`

#### Scenario: Later event

- **WHEN** the day's file has entries
- **THEN** the new line follows them, and they are unchanged

### Requirement: Simultaneous events are all stored

The service SHALL write the day's file only if it is unchanged since it was read. When the write is rejected because the file changed, it SHALL read the file again and retry, up to five attempts, before failing.

#### Scenario: Two events at once

- **WHEN** two events arrive together and both read the same version of the day's file
- **THEN** both responses are 200, and the file holds both lines

#### Scenario: First write of the day races

- **WHEN** two events create the day's file at the same time
- **THEN** one creates it, the other retries as an append, and the file holds both lines

#### Scenario: Contention doesn't clear

- **WHEN** every attempt is rejected as changed
- **THEN** the response is 500 after the fifth attempt, and the error is logged

### Requirement: Browsers on other origins can post

Every response SHALL allow any origin. An `OPTIONS` request SHALL get 204 allowing `POST` and the `content-type` header, without reading or writing storage.

#### Scenario: Preflight

- **WHEN** a browser sends a preflight for a JSON POST
- **THEN** the response is 204 with the CORS headers the browser needs to send it

### Requirement: Bad requests are told apart from failures

A method other than `POST` or `OPTIONS` SHALL get 405 with an `Allow` header. A missing or unparsable body SHALL get 400. Neither SHALL touch storage. A storage failure SHALL get 500 and be logged.

#### Scenario: Invalid JSON

- **WHEN** a POST's body isn't valid JSON
- **THEN** the response is 400 and nothing is stored

#### Scenario: Storage down

- **WHEN** the store rejects
- **THEN** the response is 500 and the error is logged

### Requirement: Request headers are not logged

The service SHALL NOT write request headers to its logs.

#### Scenario: Request with a cookie

- **WHEN** a request carries a cookie and an IP address header
- **THEN** neither value appears in the function's logs

### Requirement: The handler is testable without AWS

Importing the endpoint SHALL create no storage client, and the handler SHALL take its store and clock as inputs.

#### Scenario: Import only

- **WHEN** the module is imported with no AWS configuration
- **THEN** no client is created and no error is thrown
