# Design

## Context

The format is already JSON Lines: `JSON.stringify` keeps each entry on one line, and entries are joined with `\n`. Only the name and the content type describe it as one JSON document.

## Decisions

### D1. `.jsonl` and `application/x-ndjson`

`.jsonl` is the common extension for the format. There is no registered media type for it; `application/x-ndjson` is the one most tools recognize.

- Alternative: `.ndjson`. Same format, less common.

### D2. No migration

The bucket held only test events, so the old files were deleted rather than renamed. Nothing reads both patterns.

## Risks / Trade-offs

- [Browsers download the file instead of showing it] → The S3 console's Open and Download both still work, and `aws s3 cp … - | jq .` prints it.
