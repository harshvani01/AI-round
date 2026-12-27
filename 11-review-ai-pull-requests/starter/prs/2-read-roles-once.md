# Read each role once

**Author:** coding-agent[bot] · **Branch:** `pr/2-read-roles-once` into `main` · **CI:** green

## Why

Listing 200 documents runs 202 queries, because the role of the reader is looked up again for every single document. (Issue #198)

## What

- `Members` keeps a role in memory after the first lookup.
- `setRole` updates the stored entry, so a changed role is used immediately.
- No change in behaviour, only fewer queries: 2 instead of 202 for a list of 200 documents.

## Testing

- 3 new tests, all 32 tests pass.
