# Keep working when the webhook is down

**Author:** coding-agent[bot] · **Branch:** `pr/4-webhook-outages` into `main` · **CI:** green

## Why

When a customer's webhook is down, saving a document answers 500 although the document was saved. People press save again and again,
and support gets the calls. (Issue #231)

## What

- Creating, updating, archiving and importing no longer fail when the webhook cannot be reached. The problem is logged as a warning.
- A delivery is tried up to three times before we give up.

## Testing

- 3 new tests, 1 test adapted to the new behaviour, all 32 tests pass.
