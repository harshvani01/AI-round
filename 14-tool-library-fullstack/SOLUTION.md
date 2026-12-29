# Solution & approach — Tool Library (full-stack)

> Spoilers. Try [README.md](README.md) first. Reference code: [./solution/](solution/)

## The approach, step by step

The path for 75 minutes, with the question that leads to each idea. "Red tests" is how many still fail after each fix,
so you can compare. If you are stuck, read only as far as the step you are at. The general method is in
[MASTER-SOLUTION.md](../MASTER-SOLUTION.md).

1. **Read and click (minutes 0 to 15).** `server/app.js` is the table of contents. Start the app and walk through the
   five tickets like a user. Run the 50 tests: 29 are red.
2. **Five tickets: follow the value (15 to 40).** Write down every stop of one value, from the field on the page to the
   database and back. *Ask yourself: where is it still right?* Look at the request that leaves the browser first,
   because it tells you which half you have to read. Start with ticket 1: it writes wrong data, and it hides ticket 2.
   Red tests: 29, 27, 24, 21, 19, 17.
3. **The waiting list, server first (40 to 60).** *Ask yourself: who tells the server that 48 hours are over?* Nobody,
   and a timer would be lost at the next restart. So store *when* a hold ends, and work out the line from the stored
   rows and the current time whenever somebody asks. The check and the write belong together in one block, otherwise two
   clicks at the same moment put one person into the line twice. Red: 6.
4. **The page (60 to 65).** A few texts and buttons. Red: 5, 2. If your time is up, stop before this step: the rules are
   complete, and you can say what is missing.
5. **The cheap list (65 to 75).** *Ask yourself: how often do I ask the database for 300 tools?* 702 times. Read each
   table once and put the list together in memory. Red: 0. At the end say what you did not check.

## TL;DR

* **Ticket 1** (`web/api.js`): `borrow` unpacks a field `member`, but the store passes `memberId`. The value becomes
  `undefined`, `JSON.stringify` leaves it out, and the server reads a missing name as "the signed-in member".
* **Ticket 2** (`server/loans.js`): the server remembers how many tools a member has. A loan clears that memory, a return
  does not.
* **Ticket 3** (`web/store.js`): `refresh` shows every answer that arrives, so a slow old one replaces a newer one.
* **Ticket 4** (`web/dates.js`): `new Date('2026-03-16')` is midnight in UTC. In Portland that is still March 15.
* **Ticket 5** (`web/views.js`): the views paste names into the HTML, so the browser reads `<pair>` as a tag. The same gap
  lets a name run a script. Escape once, at the moment text becomes HTML.
* **Waiting list:** one pure function, `lineAt(rows, now)`, turns stored rows and the time into the line as it is now.
  Reads use it directly, every write first stores its result, and all writes run in `db.exclusive`. No timers.
* **Cheap list:** four bulk reads and one lookup of the signed-in member. 5 queries instead of 702 for 300 tools.
* Red tests after each step: 29, 27, 24, 21, 19, 17 (tickets), 6 (server half of Part 2), 5, 2 (page), 0 (bulk reads).

## How the code fits together

```mermaid
flowchart LR
  M[main.js and index.html] -->|actions| S[store.js state]
  S -->|state| V[views.js HTML] --> M
  S --> C[api.js] -->|HTTP| A[app.js routes]
  A --> L[loans.js rules and cache]
  A --> T[catalog.js list]
  A --> W[waitlist.js lines and holds]
  L & T --> W
  L & T & W --> D[(db.js)]
```

A click runs a store action. It sends one request, shows the receipt or the refusal, and calls `refresh()`, which loads
the account and the list again. Every bug below breaks one of three rules: what the server remembers equals what the
tables say; the page shows the newest thing it asked for; a value keeps its name and its meaning when it crosses a layer.

## Step 0 — Orient before you touch anything

Ten to fifteen minutes: `package.json`, `server/app.js` (the routes are the table of contents), `loans.js`, `catalog.js`,
`db.js`, then `web/store.js`, `api.js`, `views.js`. Start the app and click through the five tickets. Then run the tests
and read the names. Real output of the starter, cut to the red tests of Part 1 and the summary:

```text
✖ a tool borrowed at the desk for a member is on the account of that member (221.9607ms)
✖ a loan for a member does not count against the volunteer (87.5095ms)
✖ the desk can swap a tool for a member who is at the limit (37.2591ms)
✖ a tool that came back no longer counts against the limit (13.6913ms)
✖ a return at the desk makes room for the member who had the tool (13.4268ms)
✖ the list stays on the newest search when an older answer arrives late (8.7637ms)
✖ an older list does not come back after a loan or a new sign-in (10.19ms)
✖ an older search that fails late does not show an error (7.768ms)
✖ the card and the receipt name the same due date in Los Angeles (634.7636ms)
✖ a due date is the same day of the calendar everywhere on earth (417.9249ms)
✖ names that contain HTML are shown as text in every view (16.1851ms)
✖ a name with quotes stays inside its attribute (0.4563ms)
ℹ tests 50
ℹ pass 21
ℹ fail 29
```

| Red tests | Belong to |
|---|---|
| 3 about the desk | ticket 1; the third one (`the desk can swap a tool...`) also needs ticket 2 |
| 2 about returns, 3 about searches, 2 about due dates, 2 about names | tickets 2, 3, 4 and 5 |
| 15 in the two `part2-` files | the feature: 11 get `404 unknown-address`, 2 say `join is not a function`, 2 are about cards |
| 2 in the `part3-` file | `listing 300 tools took 402 queries`; the other one needs the waiting list first |

## Part 1 — Debugging

**Why this order.** Ticket 1 writes wrong data into real accounts, so it does the most damage, and it hides ticket 2 in
the swap test. (Starting with ticket 2 also gives 27 red tests, but the swap test keeps the message of ticket 1.) The
others depend on nothing. Ticket 5 looks smallest and is a security hole: in a live system I would ship it first. Always:
see it happen, find the first place where the value is off, fix it there, run everything, compare names and messages.

### Ticket 1 — the loan lands on the wrong account

**Symptom.** `got { holder: 'Rosa Lind', mine: false }, expected { holder: 'Ama Okafor', mine: true }` for the ladder.
The notice on the page already has the wrong name in it: `Extension ladder for Rosa Lind, due back on 2026-03-16`.

**Hypothesis.** The page knows the name and the server does not, so it is lost on the way. Follow the value:

| Hop | Where | Value |
|---|---|---|
| 1 | `main.js`, *Borrow for* changes | `'okafor'` |
| 2 | `store.state.borrowerId` | `'okafor'` |
| 3 | argument of `api.borrow` | `{ toolId: 'ladder', memberId: 'okafor' }` |
| 4 | body of `POST /api/loans` | `{"toolId":"ladder"}` **(lost here)** |
| 5 | `body.memberId` in `app.js` | `undefined`, so the borrower is `me`, Rosa |
| 6 | row in `loans`, receipt, card | Rosa |

**Confirm it cheaply.** The green test `the API lends to the member that a volunteer names` says the server is right when
it is asked correctly. The network tab of the browser shows hop 4. So does a `fetch` that only prints its arguments, given
to `createApi`: `POST /api/loans {"toolId":"ladder"}`.

**Root cause.** Three quiet steps: `({ toolId, member })` unpacks a field that nobody passes, `JSON.stringify` leaves out
fields that are `undefined`, and the server has a default for a missing name. Nothing complains.

```diff
@@ web/api.js
-    borrow: ({ toolId, member }) => request('POST', '/api/loans', { toolId, memberId: member }),
+    borrow: ({ toolId, memberId }) => request('POST', '/api/loans', { toolId, memberId }),
```

**Result:** 23 pass, 27 fail. The swap test is still red with a new message. It used to fail before the return, now it
fails after it: `the page says after the return: got 'Ama Okafor already has 3 tools', expected 'Extension ladder for ...`
That is ticket 2, which ticket 1 was hiding. **Lesson:** nobody checks field names that cross a boundary. Look at the
request that leaves the browser before you study either side.

### Ticket 2 — back in the shed, still on the account

**Symptom.** In the words of the test:
`the account after the return: got { activeLoans: 3, canBorrow: false }, expected { activeLoans: 2, canBorrow: true }`.

**Hypothesis.** "The next morning it worked", and the server restarts at night with the same data: something in its memory
is stale. **Confirm** on the running starter:

```powershell
$ben = @{ 'x-member-id' = 'ben' }; $api = 'http://localhost:3000/api'
(irm $api/me -Headers $ben).activeLoans                     # 3
irm $api/tools/drill/return -Method Post -Headers $ben      # Cordless drill is back, thank you
(irm $api/me -Headers $ben).activeLoans                     # 3
(irm $api/tools -Headers $ben).tools.Where{ $_.mine }.id    # saw, washer
```

The table knows two loans, the account says three. The return was stored, but the account is not counted from the table.

**Root cause.** `eligibility()` keeps its answer "until the loans of the member change", as its comment says. `borrow`
deletes the entry, `giveBack` does not. It must be `loan.memberId`, not `by.id`: at the desk, the person who returns the
tool is not the borrower.

```diff
@@ server/loans.js, giveBack
       await db.update('loans', { id: loan.id }, { returnedAt: clock() });
+      eligibilityOf.delete(loan.memberId);
```

**Would removing the cache be wrong?** No. All 50 tests stay green without it, and less can go stale. But `GET /api/me`
then costs 2 queries instead of 1, on every keystroke. That is a decision about load: say it, do not hide it in a bug fix.
**Result:** 26 pass, 24 fail. **Lesson:** for every cache, list the writes that change its answer and check each one.

### Ticket 3 — the list jumps back

**Symptom.** `the list for "sander": got 'Belt sander, Circular saw, Pressure washer', expected 'Belt sander'`.

**Hypothesis.** Two requests are on their way and the older one comes back last. **Confirm** on the page with `LAG=1500`:
in 20 tries of typing *san* fast, the starter ended on an older list 12 times, the solution never. A small script shows it
without a browser, with the real store and a hand-made API that answers `s` after 50 ms and `sander` after 5 ms. The
starter ends with `box: sander list: answer to "sander"` and then `box: sander list: answer to "s"`.

**Root cause.** `refresh` shows whatever arrives. Number the requests; only the newest one may change the page:

```diff
@@ web/store.js
+  let newestRefresh = 0;
...
   async function refresh() {
+    const id = ++newestRefresh;
+    const show = (changes) => id === newestRefresh && update(changes);
     try {
       const [me, { tools }] = await Promise.all([api.me(), api.tools(state.query)]);
-      update({ me, tools, error: '' });
+      show({ me, tools, error: '' });
     } catch (error) {
-      update({ error: error.message });
+      show({ error: error.message });
     }
```

* The guard sits in `refresh`, not in `search`: loans and sign-ins load too. It also covers the account and errors.
* It compares numbers, not texts. Type "drill" and click Borrow at once: both requests ask for "drill", but only the
  second answer knows about the loan.
* An `AbortController` that cancels the older request also works (my second implementation does only that), if you ignore
  the error it causes. Debouncing is no fix: it sends fewer requests, but two slow ones can still cross.

**Result:** 29 pass, 21 fail. **Lesson:** after every `await` in a page, ask whether the user still wants this answer.

### Ticket 4 — a day early

**Symptom.** The receipt says 2026-03-16, but `the card in Los Angeles says "Cordless drill ... Due Sun, Mar 15 Return"`.
The receipt is text from the server, the card goes through `formatDay`.

**Hypothesis.** Portland sees it, Berlin does not, and choosing San Francisco in DevTools brings it out: a time zone.
**Confirm** by printing `formatDay('2026-03-16')` and `new Date('2026-03-16')` in two time zones (set the environment
variable `TZ` before `node` starts):

```text
Europe/Berlin Mon, Mar 16 | Mon Mar 16 2026 01:00:00 GMT+0100 (Central European Standard Time)
America/Los_Angeles Sun, Mar 15 | Sun Mar 15 2026 17:00:00 GMT-0700 (Pacific Daylight Time)
```

**Root cause.** A due date is a day. `new Date('2026-03-16')` turns it into a moment, midnight UTC, and
`toLocaleDateString` writes the local day of that moment. Read and write it in the same zone and the day survives:

```diff
@@ web/dates.js
-const STYLE = { weekday: 'short', month: 'short', day: 'numeric' };
+const STYLE = { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' };
```

**Result:** 31 pass, 19 fail. **Lesson:** keep days as `YYYY-MM-DD` text as long as you can, and test date code in a zone
west and a zone east of UTC. Adding a day looks right in Portland and fails in Kiritimati (UTC+14).

### Ticket 5 — a word is missing

**Symptom.** The card of `Folding trestle <pair>` says "Folding trestle". The test says `toolList creates an <img> element`.

**Hypothesis.** `GET /api/tools` still has the full name, so the page loses it: the browser takes `<pair>` for a tag.
**Confirm** in the Elements tab of DevTools: the card contains an empty `<pair>` element. Then try something worse: a tool
named `Drill <img src=x onerror=alert(2)>` opened an alert box in the starter (I ran it in a real browser).

**Root cause.** `views.js` pastes text into HTML, where five characters have a meaning of their own. This is not a display
problem: whoever names a tool can run a script in the browser of everybody who opens the page.

```diff
@@ web/views.js
-    <h2>${tool.name}</h2>
-    <p>${tool.category} · ${statusText(tool)}</p>
+    <h2>${escapeHtml(tool.name)}</h2>
+    <p>${escapeHtml(tool.category)} · ${statusText(tool)}</p>
@@ shortened: the same for me.name, member.name, tool.holder, the name in aria-label, and the whole notice @@
+const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
+function escapeHtml(text) {
+  return text.replace(/[&<>"']/g, (character) => ENTITIES[character]);
+}
```

Escape where text becomes HTML: not on the server (it returns names, not HTML), not in the store, and not twice. Receipts
contain names, so the notice needs it too. All five characters matter: without the quotes, `6" bar clamp` breaks out of
its attribute; without `&`, the name `R&amp;D` shows as `R&D`.

**Result:** 33 pass, 17 fail; Part 1 is green. **Lesson:** when text disappears from a page, ask what the browser made of it.

## Part 2 — Features

**In my own words.** Every tool has a line, with each member in it at most once. When the tool comes back, the first one
has 48 hours. When they are over, the next one has 48 hours from that moment, and so on, no matter when somebody looks.

| Where does a hold live? | Verdict |
|---|---|
| `setTimeout` on return | Forbidden, and lost at every restart. I tried it: 5 red tests, a fake clock does not fire timers |
| A flag that the next visitor updates | The next hold starts when somebody looks, not when the last one ended: 2 red tests |
| A time on the first row, read by a pure function | **Chosen** |

* A row is `{ id, toolId, memberId, holdUntil }`, in the order of joining. Only the first row can have a `holdUntil`.
* A tool that is not on loan and has somebody in line is on hold, so `on-hold` needs no field of its own.
* Joining is "add me unless I am there", a write that depends on a read. `borrow` uses `db.exclusive` for that, so I do too.

The rule, and the function inside `createWaitlist` that stores what the rule says (`server/waitlist.js`):

```js
export function lineAt(rows, now) {
  const line = [...rows];
  while (line.length > 0 && line[0].holdUntil !== null && line[0].holdUntil <= now) {
    const { holdUntil } = line.shift();
    if (line.length > 0) line[0] = { ...line[0], holdUntil: holdUntil + HOLD_MS };
  }
  return line;
}

  async function settle(tool) {
    const rows = await db.find('waitlist', { toolId: tool.id });
    const line = lineAt(rows, clock());
    if (line.length < rows.length) {
      const ended = rows.slice(0, rows.length - line.length);
      await db.remove('waitlist', { id: ended.map((row) => row.id) });
      if (line.length > 0) await db.update('waitlist', { id: line[0].id }, { holdUntil: line[0].holdUntil });
    }
    return line;
  }
```

`holdUntil + HOLD_MS` is the important detail: the next hold starts where the last one ended, not at `now`. Without
`settle`, an ended row would stay in front and later throw the next member out of the line while the tool is on loan
(`a line that has run out does not affect the next loan` catches that). Joining keeps the check and the write together:

```js
  function join(tool, member) {
    return db.exclusive(async () => {
      const line = await settle(tool);
      if (!line.some((row) => row.memberId === member.id)) {
        const loan = await db.get('loans', { toolId: tool.id, returnedAt: null });
        if (loan?.memberId === member.id) throw new HttpError(409, 'already-yours', `You have it: ${tool.name}`);
        if (!loan && line.length === 0) throw new HttpError(409, 'tool-available', `You can borrow it now: ${tool.name}`);
        line.push(await db.insert('waitlist', { toolId: tool.id, memberId: member.id, holdUntil: null }));
      }
      return lineFor(member.id, line);
    });
  }
```

"Am I in line?" comes first, so joining again is harmless even during my own hold. `leave` removes the row and starts a
new hold only if that row had one. `borrow` and `giveBack` change like this:

```diff
@@ server/loans.js, borrow
       if (await openLoan(tool)) throw new HttpError(409, 'on-loan', `${tool.name} is on loan`);
+      const [first] = await waitlist.settle(tool);
+      if (first && first.memberId !== member.id) throw new HttpError(409, 'on-hold', `${tool.name} is on hold`);
...
       eligibilityOf.delete(member.id);
+      if (first) await db.remove('waitlist', { id: first.id });
@@ server/loans.js, giveBack
       eligibilityOf.delete(loan.memberId);
+      await waitlist.startHold(await waitlist.settle(tool));
```

The check looks at `member`, the borrower, not at the signed-in person, so a volunteer can hand the tool to the right
member and to nobody else. With two routes in `app.js` and the line in the list, tool by tool for now: 44 pass, 6 fail.
This is the server half. If your hour is over, stop here: the rules are complete, the page and the query count are not.

**The page.** `api.js` and `store.js` get `join` and `leave`, one line each, because `change()` does the rest (45 / 5).
`main.js` stays as it is: it runs the action named in `data-action`. `views.js` gets the texts and buttons of the README
table (48 / 2). The new texts are fixed words and numbers, so there is nothing new to escape.

**Edge cases:** joining twice at the same moment or during my own hold; exactly 48 hours against one millisecond less;
holds that pass on with no visitor; a running hold that must not restart when somebody else leaves, not even the member who
just missed theirs. **Complexity:** `join` takes 5 queries, `leave` 4. `lineAt` is O(length of the line).

**One test I would add,** because the README only implies it: Cleo's hold starts while she has three tools. Borrowing
answers `409 limit-reached`, she returns one, and borrowing works, because the hold kept running. (I ran it: it passes.)

## Part 3 — Make the list cheap

**Why the obvious version is not enough.** One list of 300 tools, 100 on loan, against a database where a query takes 1 ms
and at most 10 run at once (my own measurement; the times depend on the machine):

| Version | Queries | Time | Most queries at once |
|---|---|---|---|
| Starter: loan and borrower per tool | 402 | about 0.5 s | 1 |
| The same loop with the waiting list | 702 | about 0.8 s | 1 |
| `Promise.all` over the tools | 702 | about 0.1 s | 300 sent, 10 running |
| Loans in bulk, the line read in a helper | 304 | about 0.3 s | 1 |
| Bulk reads (solution) | 5 | about 0.02 s | 1 |

`Promise.all` hides the problem from one user. The database still does 702 queries, and they arrive in a burst for every
keystroke of every member. The number that matters is the number of queries.

**The insight.** The list needs four sets of rows, not 300 small answers. Read each set once, build a `Map` for each, and
put the list together in memory. Nothing below the loop may ask the database again, and here Part 2 pays off: `lineAt` is
a pure function, so it can run 300 times for free. From `server/catalog.js`:

```js
  const toolId = tools.map((tool) => tool.id);
  const loans = await db.find('loans', { toolId, returnedAt: null });
  const holders = await db.find('members', { id: loans.map((loan) => loan.memberId) });
  const waitlist = await db.find('waitlist', { toolId });

  const loanOf = new Map(loans.map((loan) => [loan.toolId, loan]));
  const memberOf = new Map(holders.map((holder) => [holder.id, holder]));
  const rowsOf = Map.groupBy(waitlist, (row) => row.toolId);
  return tools.map((tool) => {
    const loan = loanOf.get(tool.id);
    const line = lineAt(rowsOf.get(tool.id) ?? [], now);
    return describe(tool, loan, memberOf.get(loan?.memberId), line, member);
  });
```

`describe` lost its `async` and its `db` argument: it cannot send a query any more. Ended holds are not cleaned up here.
That would be a write per tool again, in a request that only reads.

**Complexity.** From 2 + 2 × tools + loans queries down to 5, and O(tools + loans + rows in line) work. **Result:** 50 / 0.

## Using the AI assistant on this problem

| Step | Delegate | Do yourself |
|---|---|---|
| Orient | "List the routes and the file that handles each" | Read the 530 lines, click through the tickets |
| Ticket to cause | "Where is `memberId` read or written between the select box and the table?" | Look at the real request, decide which hop is off |
| Fix | A small diff that you described | Cause or symptom? Run everything, compare names |
| Waiting list | A first draft of `lineAt` and the routes, with the rules pasted | The data model, the race, the boundary at 48 hours |
| Page, queries | Markup from the table, the `Map` code | Where to escape; count the queries; `await` in helpers |

```text
BAD     Loans go to the wrong account, fix it.
BETTER  POST /api/loans leaves the browser as {"toolId":"ladder"}, but store.js calls api.borrow({ toolId, memberId }).
        Here is api.js. Which line drops memberId, and why does nothing complain? Do not change code yet.

BAD     The account is stale after a return. Fix the cache.
BETTER  eligibility() keeps an answer per member. List every write that changes that answer and say which ones clear
        the entry. The borrower and the person who returns the tool can be different people.

BAD     Add a waiting list.
BETTER  Rules pasted below. Write only a pure function lineAt(rows, now). If a hold ended at T, the next member has it
        until T + 48 h, even if now is much later. No database, no clock. Then list the edge cases you did not handle.

BAD     Optimize listTools.
BETTER  listTools sends 702 queries for 300 tools, the limit is 8. db.find accepts lists. One read per table, then Maps.
        No await inside a loop or in a helper called from a loop. The output must not change.
```

**AI traps.** I put each of these into a copy of the finished solution and ran the suite:

| The plausible mistake | Red | One real message |
|---|---|---|
| Ticket 2 fixed on the page: count my tools in the loaded list | 3 | `POST /api/loans { toolId: 'ladder' } as okafor: got 409 limit-reached, expected 201` |
| Ticket 2: clear the entry of the person at the counter (`by.id`) | 2 | `the page says after the return: got 'Ama Okafor already has 3 tools', expected ...` |
| Ticket 3: compare the search text instead of a number | 1 | `the drill on the page after the loan: got { status: 'available', mine: false }, expected ...` |
| Ticket 3: debounce in the store, no guard | 5 | `searches sent by the page: 1, expected at least 3` |
| Ticket 4: add one day before formatting | 1 | `the cards in Pacific/Kiritimati: got 'Fri, Jan 2 \| Mon, Mar 9 \| Wed, Mar 1', expected ...` |
| `join` without `db.exclusive` | 1 | `length of the line for Cleo and for Dev: got [ 4, 4 ], expected [ 2, 2 ]` |
| `startHold` opens its own `db.exclusive` inside the outer one | 12 | `POST /api/tools/drill/return as ben: no usable answer within 3000 ms (TimeoutError)` |
| A hold that never ends | 5 | `POST /api/loans { toolId: 'drill' } as dev: got 409 on-hold, expected 201` |
| The next hold starts at `now`, not at the end of the last one | 2 | `after 100 hours: got { status: 'on-hold', waiting: 2, myPosition: 2 }, expected ...` |
| Names escaped on the server and again in the view | 1 | `the card (no notice) says "Nuts &amp; bolts tray Odds & ends · Available Borrow", expected ...` |
| Names escaped, but only `<`, `>` and the quotes | 1 | `toolList shows 0 of 3 names as they were typed: "R&D <img src=x onerror=alert(1)> ...` |
| `Promise.all` over the tools | 2 | `listing 300 tools took 702 queries, expected at most 8` |
| `forEach(async ...)` around the delete in `settle` | **0** | none, the whole suite stays green |

The last row is the dangerous one. `forEach` ignores the promise, so nobody waits for the delete and nobody handles its
error. The in-memory tables answer in order and never fail, so no test notices. I made that delete fail: the solution
answers `500` and keeps running, the `forEach` version ends the whole server process (exit code 1). Only reading finds it:
search every diff for `forEach(async` and for calls without `await`.

**If the assistant is weak or not allowed:** follow one value by hand, as in ticket 1; put a `console.log` into
`request()` in `api.js` and `answer()` in `app.js`; write `lineAt` on paper with three members and a time axis; print
`db.queries` before and after a request. None of this needs more than the 530 lines you have read.

## What to say out loud

* "The missing word is no display problem: the browser reads the name as HTML, so the name could also be a script."
* "The server test for lending in a member's name is green, so the value is lost before the request."
* "It worked the next morning and the server restarts at night, so I look for something it keeps in memory."
* "The count went from 29 to 27, and one test changed its message: ticket 1 was hiding ticket 2."
* "A due date is a day, not a moment. The end of a hold is a moment, not a day. I treat them differently."
* "Joining is a check followed by a write, so it goes into the same exclusive block that borrowing uses."
* "The hold rule is a pure function of rows and time, so I can test it without a server and call it 300 times for free."
* "This draft uses `forEach` with an async function. The tests are green, but nobody waits for the delete, so I change it."

## Likely follow-ups from the interviewer

* **Is the fallback to the signed-in member a good idea?** For members it is convenient. For volunteers it turned a small
  client bug into wrong data without any error. I would answer `400` when a volunteer names nobody, after checking who
  else calls the API. That changes the contract (3 of 50 tests turn red). It would have exposed ticket 1, not fixed it.
* **Two copies of the server?** Each has its own cache. I ran two apps on one database: after a return through the first,
  it said 2 loans and the second still 3. `db.exclusive` also orders work in one process only. I would drop or share the
  cache, add unique indexes (one open loan per tool, one row per tool and member), and use one transaction per write.
* **Show until when a hold runs?** Send `holdUntil` as a full timestamp and format date *and* time in the zone of the
  reader. That is right here because it is a moment. The due date is a day and must not move.
* **Who sends the message when a hold starts?** No code runs at that moment. A job every few minutes looks for ended
  holds, calls `settle`, and sends one message per new hold, with a `notifiedAt` field against doubles. The rule stays in
  `lineAt`, so a late job delays a message but never makes the data wrong.
* **30,000 tools?** The answer itself: 300 tools are about 48 kB of JSON, so 30,000 would be about 5 MB per keystroke.
  Search and page in the database, send 50 cards, and use joins instead of long lists of ids.

## Self-check rubric

| Did you... | Strong | Weak |
|---|---|---|
| [ ] reproduce each ticket before changing code | on the page or with a short script | edited until a test turned green |
| [ ] name the first hop where the value was off | with evidence, such as the request body | "probably the server" |
| [ ] compare names and messages after each fix | saw ticket 2 appear behind ticket 1 | looked at the count only |
| [ ] keep the rules on the server | the page only shows them | hid a button and called it a hold |
| [ ] put check and write into one block | explained the race first | "that never happens" |
| [ ] escape once, at the right place | could say why not on the server | escaped wherever a test was red |
| [ ] count the queries and review the assistant's code | knew the number before and after, found a mistake | "it feels faster", pasted unread |

## Reference solution map

| File in `solution/` | Lines | What changed |
|---|---|---|
| `web/api.js` | +3 −1 | ticket 1; `join`, `leave` |
| `server/loans.js` | +6 −1 | ticket 2; hold check in `borrow`, new hold in `giveBack` |
| `web/store.js` | +11 −3 | ticket 3; `join`, `leave` |
| `web/dates.js` | +1 −1 | ticket 4 |
| `server/waitlist.js` | new, 73 | `lineAt`, `lineFor`, `settle`, `startHold`, `join`, `leave` |
| `server/app.js` | +14 −2 | two routes, the time for the list |
| `web/views.js` | +30 −10 | ticket 5 (`escapeHtml`); texts and buttons of the waiting list |
| `server/catalog.js` | +20 −8 | line and hold per tool, bulk reads |
| everything else, including `test/` | same | |
