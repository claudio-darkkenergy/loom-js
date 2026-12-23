# event-log-service Delta

## MODIFIED Requirements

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
