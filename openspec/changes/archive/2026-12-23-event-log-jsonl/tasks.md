# Tasks

## 1. Tests

- [x] 1.1 Expect `.jsonl` keys and the `application/x-ndjson` content type in the entry, handler, store and endpoint tests, and see them fail.

## 2. Implementation

- [x] 2.1 `buildLogKey` names the file `.jsonl`; the S3 store writes `application/x-ndjson`.

## 3. Verify

- [x] 3.1 `test-ci`, `type-check`, `format:check` and `openspec validate --strict`.
- [x] 3.2 After deploy, post one test event and check the stored file's name, content type and line.
