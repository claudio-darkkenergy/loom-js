# Store event logs as JSON Lines files

## Why

Each day's log file holds one JSON object per line, but it is named `.json` and stored as `application/json`. Viewers read it as a single JSON document, so a file with more than one event shows as a parse error in the S3 console's preview and in Firefox.

## What Changes

- The day's file is named `<prefix>/<YYYY-MM-DD>.jsonl`.
- It is stored with content type `application/x-ndjson`.
- Unchanged: the entry shape, one line per event, the conditional writes, the URL and every response.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `event-log-service`: the day's file name and its content type.

## Impact

- `services/utils/log-entry.ts`, `services/utils/s3-log-store.ts` and their tests.
- No data migration: the bucket's earlier `.json` files were test events and have been deleted.
- The IAM role's access covers `app-event-logs/*`, so the new names need no policy change.
- No package release. The services project deploys from `main`.
