# Replace the if/else router with a route table

**Author:** coding-agent[bot] · **Branch:** `pr/3-route-table` into `main` · **CI:** green

## Why

Adding a route means editing a 40-line if/else chain and remembering the 405 case every time.

## What

- New `src/router.js`: `createRouter(rows)` finds the handler for a method and a path and extracts the parameters.
- `src/app.js` lists its 8 routes in one table.
- No change in behaviour: same paths, same status codes; trailing and double slashes are still accepted.

## Testing

- 5 new tests for the router, all 34 tests pass.
