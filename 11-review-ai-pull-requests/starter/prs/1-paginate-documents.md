# Paginate the document list

**Author:** coding-agent[bot] · **Branch:** `pr/1-paginate-documents` into `main` · **CI:** green

## Why

The start page of a workspace downloads every document. For our largest customer that is 4,000 rows and takes seconds. (Issue #212)

## What

- `GET /workspaces/:workspace/documents` accepts `limit` (1 to 100, default 50; anything else is a 400) and `cursor`.
- The answer has a new field `nextCursor`. Send it back as `cursor` to get the next page. It is `null` on the last page.
- Cursors instead of page numbers, so nobody misses or sees a document twice when others create documents in the meantime.
- The default of 50 is agreed with the web team; they already read `nextCursor`.

## Testing

- 4 new tests, all 33 tests pass.
