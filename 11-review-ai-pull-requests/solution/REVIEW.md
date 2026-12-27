# My review

A model answer. The rules are in [CONTRIBUTING.md](CONTRIBUTING.md); line numbers refer to the pull request branches.

## PR 1: Paginate the document list

- **What it changes and why:** Lists come in pages of up to 100 documents instead of everything at once, because large
  workspaces load slowly. The next page starts after the `updatedAt` of the last document shown.
- **Verdict:** request changes
- **Blocking**
  - `src/documents.js:32` and `:34`: the cursor is only a timestamp, and the next page takes documents with `updatedAt <
    cursor`. Documents that share the timestamp of the last one shown never appear on any page. This is not rare:
    `importMany` gives a whole batch one timestamp (line 66). I imported 5 documents and read pages of 2: the first page
    shows 2, the second is empty, `nextCursor` is null, 3 documents are gone (rule 5). Suggest a cursor made of
    `updatedAt` and `id`, and the same pair as sort order. The new tests miss it because every document in them has its
    own timestamp.
  - `src/documents.js:25`: the description promises a 400 for a `limit` outside 1 to 100. `limit=100000` returns
    everything, `limit=-5` returns all but the last five, `limit=0` and `limit=abc` silently mean 50, and `limit=0.5` is
    a 500 (rules 1 and 6). `cursor=garbage` returns an empty list with a 200, which looks like "no documents".
- **Not blocking**
  - Question: somebody who edits a document while I page moves it to the top, so I will not see it on a later page. Fine
    for a start page, but the description could say it.

## PR 2: Read each role once

- **What it changes and why:** Keeps roles in memory so that listing 200 documents needs 2 queries instead of 202.
- **Verdict:** request changes (security)
- **Blocking**
  - `src/members.js:9`, `:17` to `:20`: the cache key is the user id alone, but a role belongs to one workspace (rule
    3). An admin of `acme` who opens `acme` first is an admin everywhere: I listed `globex`, where she has no role, and
    got a private document called "Salaries". The other way round, whoever opens a foreign workspace first is locked out
    of their own.
  - `src/members.js:39`: `remove` does not touch the cache. A member who has used the API keeps full access after being
    removed, until the process restarts. And with several server processes, a corrected cache would still be wrong in
    all the others (rule 3).
  - Suggestion: no shared cache at all. `require` already returns the role, so `list` can look it up once and use it for
    every row. That is the same 2 queries without any state that can be outdated.
- **Not blocking:** nothing else

## PR 3: Replace the if/else router with a route table

- **What it changes and why:** Moves the routing into a table and a 28-line router, to make adding routes easier. No
  change in behaviour intended.
- **Verdict:** approve
- **Blocking:** none. It is the largest diff, so I compared it with `main`: 100,020 generated requests (paths, methods,
  two users), status and body identical, all eight routes reached.
- **Not blocking**
  - nit: `notFound` is imported in `src/app.js:2` and no longer used.

## PR 4: Keep working when the webhook is down

- **What it changes and why:** A failing webhook should not turn a successful save into a 500. Deliveries are tried
  three times, then logged.
- **Verdict:** request changes (data loss)
- **Blocking**
  - `src/documents.js:79` to `:85` and `:93` to `:99`: the `try` also contains the database write. If the write is
    refused, the error is logged and the user gets a 200 with text that was never stored. Two people edit version 1, ada
    saves first: eli is told 200 with his text at version 2, the database keeps ada's (rule 4). When he saves again, he
    overwrites hers without a conflict. The log line calls it "could not notify". Suggest: only the notification inside
    the `try`.
  - `test/documents.test.js:108`: the test that protected this was changed from 409 to 200. "Adapted to the new
    behaviour" hides that we stop reporting conflicts, and nobody agreed to it (rule 2). Please restore it.
  - `src/documents.js:50` and `:67`: `create` and `importMany` still call `send` directly and still answer 500 after
    saving, although the description lists them (rule 1). For `create` that is the worst case, because pressing save
    again makes a second document.
- **Not blocking**
  - A timeout can mean "delivered, but the answer got lost", so retries can deliver twice. An event id would let
    receivers ignore the second one.
  - Three attempts inside the request make the user wait for the customer's webhook. Later: hand the event to a queue.

## Wrap-up

- **The pull request I improved, and what I changed:** all three; see `src/pagination.js`, `src/documents.js` and the
  tests that were added.
- **Merge order, and what to watch out for:** PR 3 first (approved, and everything else is easier to rebase onto it than
  the other way round), then 4, 2 and 1 as they get fixed. PR 1 conflicts with PR 3 in `src/app.js`. PR 1 and PR 2 merge
  without a conflict and are red together: the test of PR 2 lists 200 documents at once, and with PR 1 a page has at
  most 100.
- **What I did not check:** real HTTP, behaviour with a slow (not failing) webhook.
- **What I would tell the agent, or its owner:** a cache needs a list of everybody who writes the data; `try` starts
  after the last line that is allowed to fail loudly; a changed assertion needs a reason in the description; try your
  own change with two users, two workspaces and two equal timestamps.
