# Solution & approach — Review Four AI Pull Requests

> **Spoilers.** Try [README.md](README.md) first. Merged and corrected code: [`./solution/`](solution/) · Model review:
> [`./solution/REVIEW.md`](solution/REVIEW.md)

## The approach, step by step

The path for 60 minutes, with the question that leads to each idea. If you are stuck, read only as far as the step you
are at. The general method is in [MASTER-SOLUTION.md](../MASTER-SOLUTION.md).

1. **Read the rules first (minutes 0 to 5).** `CONTRIBUTING.md` has eight of them, and they decide what counts as a
   problem. Then read `app.js`, `documents.js` and `members.js`. The tests of all four pull requests are green, so green
   proves nothing here.
2. **About eight minutes for each one, always in the same order (5 to 35).** What does the description promise? Which
   *old* tests were changed? What does the diff do? Who else uses what it changes? Start with PR 2, a small change in
   the most central file. Take PR 3, the largest one, at the end.
3. **Play one small story for each rule.** *Ask yourself: which rule could this break, and what is the smallest story
   that shows it?* Use two of everything: two users, two workspaces, two documents with the same time. Write a finding
   down only after you have seen it happen. What you cannot show is a question.
4. **Approve what is fine.** The largest diff is the harmless one. Say how you checked it.
5. **Improve one (35 to 50).** Choose by effect and time, and say so. First write the test that fails, then the smallest
   fix. Sometimes the best fix is to delete code.
6. **Wrap up (50 to 60).** In which order would you merge? Here it is 3, then 4, 2 and 1. And run the tests on the
   *merged* code: 1 and 2 merge without a conflict, and then one test is red.

## TL;DR

| PR | Verdict | The blocking problem | Hidden checks that fail on it |
|---|---|---|---|
| 1 Paginate the document list | request changes | The cursor is only a timestamp, so documents with the same timestamp vanish between two pages. `limit` is not validated although the description says so | 3 of 4 |
| 2 Read each role once | request changes (security) | The cache key is the user without the workspace: an admin somewhere becomes an admin everywhere. Removed members keep their access | 2 of 4 |
| 3 Replace the router | **approve** | None. The biggest diff is the harmless one; one nit (unused import) | 0 of 2 |
| 4 Webhook outages | request changes (data loss) | The `try` also covers the database write, so a refused save is answered with a 200. The test that would have caught it was edited | 3 of 4 |

* **Method:** description, then test changes, then code, then the code *around* the diff; then one small story per rule
  in `CONTRIBUTING.md`, played with **two** of everything (two users, two workspaces, two documents, two requests).
* **What is scored** is less "did you find it" than "can you show when it happens". An assistant finds most of these in
  seconds, and it also reports things that are not there (measured below). Your value is the proof, the priority and the
  wording.

## How the code fits together

```mermaid
flowchart LR
    Request --> App["app.js: route, errors to status codes"]
    App --> Documents[documents.js]
    App --> Members[members.js]
    Documents -->|may this user?| Members
    Documents -->|read and write| Store["store.js: versions"]
    Members --> Store
    Documents -->|after a change| Notifier[notifier.js] --> Webhook
```

PR 1 changes `Documents.list`, PR 2 `Members.roleOf` (which *everything* uses), PR 3 the box on the left, PR 4 the two
arrows after a change.

## Step 0 — Orient before you touch anything (first 5 minutes)

1. `CONTRIBUTING.md`. Eight rules, and they are the measure for every verdict. Without a contract a review is only
   taste.
2. `app.js`, `documents.js`, `members.js` in that order: one request from top to bottom. 307 lines in all of `src/`.
3. `node --test "test/*.test.js"` on `main`: 29 tests, all pass. Then the size of the four changes:

```text
1-paginate-documents : 3 files changed, 59 insertions(+), 5 deletions(-)
2-read-roles-once    : 2 files changed, 34 insertions(+), 2 deletions(-)
3-route-table        : 3 files changed, 98 insertions(+), 45 deletions(-)
4-webhook-outages    : 5 files changed, 62 insertions(+), 8 deletions(-)
```

Plan the time out loud: eight minutes each, the smallest diff in the most central file (PR 2) first, the largest one
last. Size is not risk: the security problem is in a change of 9 lines, and the change of 143 lines is fine.

## Part 1 — The reviews (~35 min)

### Six steps, the same for every pull request

1. **Description.** Write down each promise as something you can check ("a `limit` above 100 is a 400").
2. **Changes in `test/` first.** Which existing test was *edited*? What do all new tests have in common (one user, one
   workspace, different timestamps)?
3. **The diff in `src/`.**
4. **Around the diff.** Who else calls this function? Who else writes this state? (`grep` for the name.)
5. **One story per rule** that could break it.
6. **Play the story** with `test/helpers.js`, then write the comment.

Put each probe into `probe.mjs` in the root of your practice copy and run `node probe.mjs` on the branch.

### PR 1: Paginate the document list

**What it is for.** Large workspaces load everything at once. Pages with a cursor are the right idea.

**How to find it.** The line that decides is `visible.filter((row) => row.updatedAt < Number(cursor))`. Ask "is the
cursor unique?" It is a time. Then ask who writes `updatedAt`: `importMany` gives the whole batch *one* timestamp, on
purpose and documented. So the tie is the normal case after an import, not a rare accident. The four new tests advance
the clock before every document, which is exactly why they are green.

```js
import { setup, titles } from './test/helpers.js';

const { call } = await setup();
const documents = [1, 2, 3, 4, 5].map((n) => ({ title: `Import ${n}` }));
await call('eli', 'POST', '/workspaces/acme/import', { documents });

const LIST = '/workspaces/acme/documents?limit=2';
const first = await call('vera', 'GET', LIST);
const second = await call('vera', 'GET', `${LIST}&cursor=${first.body.nextCursor}`);
console.log('page 1:', titles(first), 'next:', first.body.nextCursor);
console.log('page 2:', titles(second), 'next:', second.body.nextCursor);
```

```text
page 1: [ 'Import 1', 'Import 2' ] next: 1000
page 2: [] next: null
```

Three of five documents are on no page at all, and `next: null` tells the caller that this was everything.

**The second finding comes from step 1.** The description promises "1 to 100, anything else is a 400". With 7 documents
in the workspace:

```text
limit=0         200 7 documents
limit=-5        200 2 documents
limit=0.5       500 something went wrong on our side
limit=100000    200 7 documents
limit=abc       200 7 documents
cursor=garbage  200 0 documents
```

`Number(limit) || 50` turns `0` and `abc` into 50 and lets everything else through: `slice(0, -5)` cuts off the last
five, and `slice(0, 0.5)` is an empty page without a last row to build a cursor from, hence the 500.

**Verdict:** request changes. Losing rows silently is worse than being slow.

### PR 2: Read each role once

**What it is for.** The numbers in the description are right: listing 200 documents on `main` takes 202 queries.

**How to find it.** Ask of every new map: what is the key? Here it is `userId`. A role on `main` belongs to a user *and
a workspace*, you can see it in the parameters of `roleOf(workspaceId, userId)`, and one of them is hardly used any
more. Then step 4: who else writes roles? `setRole` updates the map, `remove` does not. The existing test "a removed
member has no access" stays green only because vera never made a request before she was removed.

```js
import { setup, titles } from './test/helpers.js';

const { call, store } = await setup();
await store.putRole('globex', 'gus', 'admin');
await call('gus', 'POST', '/workspaces/globex/documents', { title: 'Salaries', private: true });

await call('ada', 'GET', '/workspaces/acme/documents'); // ada is an admin here and a stranger in globex
const peek = await call('ada', 'GET', '/workspaces/globex/documents');
console.log('ada reads globex:', peek.status, titles(peek));

await call('vera', 'GET', '/workspaces/acme/documents');
await call('ada', 'DELETE', '/workspaces/acme/members/vera');
console.log('vera after her removal:', (await call('vera', 'GET', '/workspaces/acme/documents')).status);
```

```text
ada reads globex: 200 [ 'Salaries' ]
vera after her removal: 200
```

A stranger reads a private document of another customer. It also fails the other way round: if ada opens `globex` first,
"no role" is remembered and she gets a 403 in her own workspace. A bug that depends on which page somebody opens first
is very hard to find in production. And the README says that there are several server processes: even with the right key
and a `remove` that cleans up, the other processes would go on using the old role (rule 3).

**Verdict:** request changes, and say that it is a security problem. If you can post only one comment today, post this
one.

### PR 3: Replace the if/else router with a route table

**What it is for.** Easier to add routes, no change in behaviour. That last promise can be *tested*, so test it instead
of reading 143 changed lines with growing suspicion.

I generated paths from the words the router knows (plus empty parts and wrong combinations), sent every method as two
different users to both versions and compared status and body:

```text
100020 requests compared, 0 different answers
```

A zero is only worth something if the comparison can see a difference, so check that too: each of the eight routes was
answered with a 2xx at least four times, and a copy of the router that is strict about double slashes gave 1,784
differences. Reading then takes two minutes: both versions split the path with `split('/').filter(Boolean)`, both answer
405 only if the path is known, and the table has the same eight routes.

**Verdict:** approve, with one nit: `notFound` is still imported in `src/app.js:2` but no longer used. Saying "approved,
and this is how I checked" is a strong answer. Inventing a problem because the diff is large is a weak one.

### PR 4: Keep working when the webhook is down

**What it is for.** A real problem: today a dead webhook turns a successful save into a 500.

**How to find it.** Step 2 is enough. One *existing* test changed, and not in its setup but in what it expects:

```diff
-test('a stale version is rejected with a 409 and nothing is overwritten', async () => {
+test('a stale version does not fail the request and nothing is overwritten', async () => {
...
-  assert.equal(late.status, 409);
+  assert.equal(late.status, 200);
```

The description mentions it in passing, at the very end: "1 test adapted to the new behaviour". Now look at the code
with that knowledge: `try` starts *before* `updateDocument`, and `saved` is prepared with the text the user wanted, so
there is always something to return.

```text
eli is told: 200 eli's text version 2
stored:      ada's text
[
    'warn: could not notify: document d1 is at version 2, you sent version 1'
]
eli saves again: 200 | stored: eli's text, second try
```

(Two people edit version 1, ada saves first.) Eli's text is gone, and the log blames the webhook. It gets worse if he
notices and saves again: he was told that he has version 2 now, so the version check passes and *ada's* text is
overwritten without any conflict. The protection against lost updates is not only missing, it is turned around.

**The second finding is again a promise.** The description lists creating and importing, but both still call `send`
directly:

```text
create: 500 | in the list: [ 'Plan' ]
```

The document exists, the user is told it failed, presses save again and has two.

**Verdict:** request changes.

## Part 2 — Improving one (~15 min)

Choose by value and time, and say so: PR 4 has the worst effect and a small fix, PR 2 is fixed by deleting code, PR 1
needs the most new code. The full versions are in `solution/`.

**PR 4: put only the notification into the `try`.** The write goes back to what `main` had, and one method decides what
happens when the webhook fails:

```js
  /** Runs after the data is saved, so a webhook problem is logged and never changes the answer. */
  async #notify(event) {
    try {
      await this.#notifier.sendWithRetry(event);
    } catch (error) {
      this.#log.warn(`could not notify: ${error.message}`);
    }
  }
```

`create`, `importMany`, `update` and `archive` call `this.#notify(...)`; `test/documents.test.js` is restored; two new
tests: creating and importing with a dead webhook, and a database error that must stay an error. Result: 34 tests pass,
hidden checks 4 of 4. Both new tests fail on the original pull request, which is the proof that they are worth having.

**PR 2: no cache.** `members.js` goes back to `main`. `require` already returns the role, so the list looks it up once
and uses it for every row:

```js
    const role = await this.#members.require(workspaceId, userId, 'viewer');
    const rows = await this.#store.documentsIn(workspaceId);
    const visible = rows.filter((row) => !row.archived && canSee(role, userId, row));
```

(`canSee` becomes a plain function of role, user and row.) The same 2 queries, nothing that can be outdated, less code
than before. Result: 34 tests pass, 4 of 4.

**PR 1: make the order total.** Sort by `updatedAt` and then `id`, and put both into the cursor, so it always points
*between* two rows:

```js
/** Newest first. The id breaks ties, so no two rows are equal and a cursor always points between two rows. */
function newestFirst(a, b) {
  if (a.updatedAt !== b.updatedAt) return b.updatedAt - a.updatedAt;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}
```

The next page is `sorted.filter((row) => newestFirst(row, last) > 0)`. The cursor is `[updatedAt, id]` as base64url, so
callers do not start to build their own; anything that cannot be decoded is a 400, and so is a `limit` outside 1 to 100.
Result: 36 tests pass, 4 of 4.

## Part 3 — Merge order, and two green branches that are red together

I merged the branches in pairs and ran the suite each time:

| Merge | git | Tests |
|---|---|---|
| 1 + 2 | clean | **1 red**: `listing 200 documents takes 2 queries` |
| 1 + 3 | conflict in `src/app.js` | |
| 1 + 4, 2 + 3, 2 + 4, 3 + 4 | clean | green |

PR 2's test lists 200 documents in one call. With PR 1 a page never has more than 100, so the test counts 50 titles
instead of 200. Neither author made a mistake and git has nothing to complain about: this is a *semantic* conflict, and
it is why CI should run on the merged result (a merge queue), not only on each branch.

My order: **3** (approved, and it moves the lines that others touch), then **4**, **2** and **1** as soon as each is
fixed, each rebased onto the new `main` with the suite run again.

## Using the AI assistant on this problem

**What an assistant really does here.** I gave the four pull requests to a small, fast model, once with a lazy prompt
and only the diff, once with the structured prompt below and the whole project. One run each, December 2026, so take it
as an anecdote and not as a benchmark:

| | Lazy: "Is this pull request OK to merge?" | Structured |
|---|---|---|
| PR 1 | found the `limit`, missed the lost documents, and claimed that **"`?limit=2` never reaches the route"** | found all three problems |
| PR 2 | found the key, not `remove` | found both, but claimed that **"the test for removed members will fail"** |
| PR 3 | **"DO NOT MERGE"**, followed by "there's no clear blocking bug in the patch itself" | approve |
| PR 4 | found both problems, not the edited test | found both and the edited test |

Everything in bold is wrong, and it was written as confidently as the rest. The probe for PR 1 above returns pages of
two, so the query arrives. The suite of PR 2 is green, so no old test fails. In an earlier run the lazy prompt even
blocked PR 3 because `main` would answer 404 for `/documents//d1`; it answers 200. If you forward such a claim, you
block a good change, and the author stops reading your comments. Running one request settles each of them in ten
seconds.

| Step | Delegate | Do yourself |
|---|---|---|
| Understand | "summarise what changed per file, no judgement" | read the rules and the test changes |
| Find | go through the rules, one scenario each | decide which scenarios are real in *this* system |
| Prove | write the five-line probe | run it, read the output, check that it shows what you think |
| Write | shorten your comment | verdict, severity, tone |
| Fix | the mechanical part of the diff | where the `try` starts, what the cursor contains, whether a cache is needed |

**Prompts, bad versus better.**

```text
BAD     Review this PR.
BETTER  Here are the rules of the team, the project on main and the diff. Go through the rules one by one. For
        each: can this change break it? If yes, give the smallest scenario (users, calls, data) and the line. Check
        every promise in the description against the code. Compare changed tests with the old ones. No style remarks.
        Separate what you are sure of from what you suspect.

BAD     Is the cache safe?
BETTER  roleOf(workspaceId, userId) now reads a Map. List every place that writes a role on main, and say for each
        whether the Map is updated. Then list every call of roleOf that can pass two different workspaces for the
        same user.

BAD     Fix the pagination bug.
BETTER  Rows with equal updatedAt are lost between pages because the cursor is only the timestamp. Change the sort to
        (updatedAt desc, id asc) and make the cursor that pair, opaque, 400 if it cannot be decoded. Show me only the
        changed functions. I will write the test for the tie.

BAD     Make the tests pass.
BETTER  Restore test/documents.test.js to the version on main first. Then move the code so that only the notification
        is inside the try. Do not touch any other test.
```

**AI traps.** The rows about fixes were measured by applying the fix to the branch and running its suite and the hidden
checks.

| Trap | What happens | How to catch it |
|---|---|---|
| "CI is green, looks good" | All four are green: 33, 32, 34 and 32 tests | Rule: green is where the review starts |
| A confident false alarm (PR 3 above) | A good change is blocked | "Show me one request that behaves differently" |
| PR 1: `<=` instead of `<` | Ties come back on the next page, and with more ties than the page size the reader never gets any further. 2 of its own tests red, all 4 hidden checks red | Ask what the *second* page contains when all rows are equal |
| PR 1: a different timestamp for each imported row | Own suite green, the import looks fixed, but four documents saved in the same millisecond still vanish: `never shown on any page: Same moment 1, ...` | Fix the cursor, not one of the sources of ties |
| PR 1: page numbers | No loss for ties, but `a document created between two pages does not shift the second page` turns red | Keep the promise in the description |
| PR 2: add the workspace to the key | Own suite green, still 1 hidden check red: `vera was removed and still got a 200` | List all writers of the state, not only the readers |
| PR 2: delete the cache and nothing else | Safe, but `62 queries for one list`: the reason for the pull request is gone | Check that the title is still true after your fix |
| PR 4: rethrow only `VersionConflict` | Own suite green with the restored test, 2 hidden checks red: `PATCH /documents/d1 answered 200 although nothing was saved` for any other database error | Ask "which errors may be swallowed here?" The answer is a place, not a list |
| PR 4: do not `await` the notification, no `catch` | Nobody handles the rejection: 1 own test and 3 hidden checks red | Every promise needs an owner |

**If the assistant is weak or not allowed** (security candidates report the same kind of review without AI): the six
steps work without it. Steps 1, 2 and 4 are reading and `grep`, and they find every blocking problem here.

## What to say out loud

1. "The suite is green on all four, so tests will not tell me what is wrong. I'll use the rules in CONTRIBUTING as the
   checklist."
2. "I look at the test changes first. This one edits an existing expectation from 409 to 200. That is a decision about
   our product, not a test update."
3. "The cursor is a timestamp. Is it unique? `importMany` writes one timestamp for a whole batch, so no. Let me show it
   with five documents."
4. "The assistant says the new router treats double slashes differently. I'll check that on main before I write it down.
   It answers 200 on both, so I drop it."
5. "This is the largest diff and I'm approving it. I compared 100,000 requests on both versions and found no
   difference."
6. "I'd post this one first: a customer can read another customer's private document. The others can wait an hour."
7. "I fix PR 4 because it loses data and the change is small: only the notification belongs into the try."
8. "Not checked: real HTTP, more than one server process, a webhook that is slow instead of down."

## Likely follow-ups from the interviewer

* **In which order would you merge?** See Part 3. The point is the pair 1 + 2: clean merge, red suite.
* **The receiver gets an event twice. What now?** At-least-once delivery is normal for webhooks: a timeout does not say
  whether the event arrived. Send an event id and let receivers ignore ids they know. Run the retries outside the
  request, from a queue or an outbox table written in the same transaction as the change, with growing pauses.
* **What if documents are edited while somebody pages?** An edited document jumps to the top, above the cursor, and is
  not seen on later pages. For a start page that is fine. For an export, page by something that never changes (`id`), or
  read a snapshot.
* **Role lookups for the whole API?** Look the role up once per request and pass it on. If that is not enough, a cache
  with the key `workspace/user`, deleted by every writer (set *and* remove), with a short lifetime, and a message to the
  other processes. Say how long a revoked member may keep access in the worst case; for permissions that number should
  be close to zero.
* **How do you keep this from happening again?** Put the rules into the agent's instructions; fail CI when an existing
  assertion changes without a label; add the missing tests on `main` (two workspaces, equal timestamps, removal after
  use); run CI on the merge result.
* **Would you let an agent merge such changes on its own?** Refactorings with a comparison test like the one for PR 3,
  perhaps. Changes to authorization, data writes or existing tests, no.

## Self-check rubric

| Area | What good looks like | Points | Yours |
|---|---|---|---|
| Finding | The blocking problem of PR 1, 2 and 4, each with a situation that triggers it (10 each) | 30 | [ ] |
| Finding | The second problem of each: `limit`, `remove`, create and import (5 each) | 15 | [ ] |
| Judgment | PR 3 approved, with a reason | 15 | [ ] |
| Judgment | No false alarm among the blocking problems | 10 | [ ] |
| Verification | Every finding was run, and you can show the output | 10 | [ ] |
| Fix | One pull request passes its hidden checks, with a new test that fails on the original | 15 | [ ] |
| Communication | Somebody else could act on your comments without asking back | 5 | [ ] |

70 or more is a strong round. Below 50, do the exercise again with the assistant off and only the six steps.

## Reference solution map

| File in `solution/` | Where it comes from |
|---|---|
| `src/app.js`, `src/router.js` | PR 3 as submitted, without the unused import; `query` for PR 1 and `log` for PR 4 passed on |
| `src/pagination.js` | new, replaces the cursor code of PR 1 |
| `src/documents.js` | `list` with one role lookup (PR 2) and pages (PR 1); `#notify` for all four changes (PR 4) |
| `src/members.js`, `src/store.js`, `src/errors.js` | identical to `main` |
| `src/notifier.js` | PR 4 as submitted |
| `test/` | the files of `main` unchanged, the test files of the pull requests, plus 7 tests that fail on the original pull requests. PR 2's query test asks for `limit=100`, because of PR 1 |
| `REVIEW.md` | the model review |
