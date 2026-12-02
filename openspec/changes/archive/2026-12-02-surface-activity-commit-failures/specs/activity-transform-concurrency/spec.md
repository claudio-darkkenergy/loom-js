## ADDED Requirements

### Requirement: A live run's rejection is reported

When a transform run's returned promise rejects while the run is still live (not superseded and not timed out), the framework SHALL report an error through the always-on console channel, naming the activity (its `label` or generated tag), carrying the rejection reason, and stating the remedy (catch inside the transform and commit an error state). The rejection SHALL still settle the run exactly as before: the ordered and serial modes release the turn, and `settled()` stops waiting on it. A retired run's rejection SHALL NOT be reported. A synchronous throw from a transform SHALL keep propagating out of `update()` to the caller.

#### Scenario: Failed lazy import is reported

- **WHEN** a `lazyImport` importer rejects (e.g. the chunk fails to load)
- **THEN** an error naming the import's activity and the rejection reason appears on the console with debug off, and the activity's value stays `undefined`

#### Scenario: Throw inside an async transform is reported

- **WHEN** an async transform throws after an `await`
- **THEN** one error appears on the console, the value keeps its last committed state, and `settled()` resolves

#### Scenario: Superseded run stays quiet

- **WHEN** a run whose `fetch` received the run's `signal` is superseded and its promise rejects with an `AbortError`
- **THEN** nothing is reported

#### Scenario: Reported rejection still releases the queue

- **WHEN** a serial run rejects while another dispatch waits behind it
- **THEN** the rejection is reported and the waiting dispatch starts
