# Solution & approach — Car Rental API
> Spoilers. Try [README.md](README.md) first. Reference code: [`solution/`](solution/)

## The approach, step by step

The path for 60 minutes, with the question that leads to each idea. "Red tests" is how many still fail after each fix,
so you can compare. If you are stuck, read only as far as the step you are at. The general method is in
[MASTER-SOLUTION.md](../MASTER-SOLUTION.md).

1. **Look around (minutes 0 to 5).** Follow one request from `app.js` to `db.js`. Run the 32 tests: 14 are red. Sort
   them by area: search, booking, prices, returns. Send one of the requests from the tickets yourself and watch it go
   wrong.
2. **The quick ones first: A, B and D (5 to 15).** *Ask yourself: does the code say exactly what the sentence says?*
   "The category is van" is not "the category contains the letters van". "A week or longer" includes the seventh day.
   And a page number from the address is a text until you convert it. Red tests: 14, 12, 11, 9.
3. **Ticket E (15 to 25).** The answer to a return is right, but the next request shows the old state. *Ask yourself:
   who writes this down?* Nobody: the changed rental is only sent back. Do E before C, because one red test looks like a
   double booking and is really a return that was never saved. Red: 6.
4. **Ticket C (25 to 40).** Do not stare at the condition. Write down how two bookings can lie next to each other
   (ticket C below lists seven cases). Then *ask yourself: when do two bookings **not** touch each other?* When one of
   them has ended by the time the other one starts. The opposite of that is the whole rule, in one line and without
   special cases. Red: 3.
5. **Ticket F (40 to 50).** Work out one example by hand before you write code: 3 days late, 5250 cents for each of
   them, makes 15750. Use the daily price that was stored with the rental, not the price of today. Red: 0.
6. **Prove that nothing else broke (50 to 60).** The 18 tests that were green at the start must still be green. Look up
   who else calls the functions you changed, and read your diff once from top to bottom.

## TL;DR
* **A, category filter:** `car.category.includes(category)` is a case-sensitive *substring* test, so
  `van` also matches `minivan` and `SUV` matches nothing. Compare the whole category, ignoring case.
* **B, paging types:** `readPaging` validates `page` / `pageSize` with a regex but returns the query
  *strings*, so `page + 1` concatenates (`"2" + 1` is `"21"`). Convert once, where input enters.
* **C, double booking:** `isCarAvailable` asks "does the new start or end fall inside an old one?"
  and misses a new range that *contains* an old one. Use the half-open rule
  `old.start < end && start < old.end`; one function serves `POST /rentals` and `GET /cars?from&to`.
* **D, discount boundary:** `days > 7` where the rule says "a week or longer": use `>=`.
* **E, return never stored:** the handler replies with an updated copy but never writes it back
  (`db` returns clones, so mutating the copy would not help): call `db.rentals.update`.
* **F, `lateFee` stub:** returns 0. Implement 150% of the rental's *stored* daily rate for each late
  day, never negative, in integer cents.
* **Order:** A, B, D (independent one-liners), then E, then C, then F: 14 → 12 → 11 → 9 → 6 → 3 → 0
  failing tests. E goes before C because it masquerades as an overlap failure.
* **Complexity:** availability is O(rentals) per call, the `from` / `to` search O(cars x rentals):
  fine here. There is no optimization phase; the second skill is not breaking the 18 green tests.

## How the code fits together
```mermaid
flowchart LR
    Client[Staff page or curl] --> App[app.js]
    App --> Cars[routes cars.js]
    App --> Rentals[routes rentals.js]
    Cars --> Avail[services availability.js]
    Rentals --> Avail
    Rentals --> Pricing[services pricing.js]
    Pricing --> Dates[dates.js]
    Cars --> Store[db.js in-memory store]
    Rentals --> Store
    Avail --> Store
```
`createApp({ db })` mounts two routers on one store. Handlers are synchronous and throw `HttpError`s
that a single error middleware turns into `{ error, message }`. `db` hands out `structuredClone`
copies, so a change exists only after `db.rentals.update(...)`. `isCarAvailable` is the one answer
to "is this car free?", used by `POST /rentals` and by the `from` / `to` filter of `GET /cars`.

## Step 0 — Orient before you touch anything (first 5 minutes)
1. `package.json`: one dependency (`express`); `npm test` runs `node --test "test/*.test.js"`.
2. Test *names* first: they are the spec, and the runner prints one line per test.
3. One request end to end, e.g. `app.js` → `routes/rentals.js` → `services/` → `db.js`. It is about
   300 lines of source: read it, do not skim it.
4. Run the tests and group the red ones by area before editing anything. Starter, trimmed (the 18 ✔
   lines are left out; the full output is 333 lines, so never paste all of it into a prompt):
```text
> node --test "test/*.test.js"
✖ category filter matches the whole category: van does not include minivan (9.4087ms)
✖ category filter ignores letter case (10.3894ms)
✖ second page of five returns the right cars and numeric paging fields (9.5216ms)
✖ from/to hides a car whose booking sits inside the requested window (12.8646ms)
✖ quote: seven days is the first length that gets 10% off (0.8352ms)
✖ lateFee: 150% of the daily rate for every late day (0.2669ms)
✖ lateFee: uses the daily rate stored on the rental (0.1918ms)
✖ rejects a booking that fully contains an existing one (14.091ms)
✖ randomized bookings on one car never double-book a day (19.1878ms)
✖ a seven-day booking already gets the 10% long-rental discount (11.4388ms)
✖ a returned rental is listed as returned and can be filtered by status (15.5716ms)
✖ a returned car can be rented again for dates inside the old booking (12.3399ms)
✖ returning the same rental twice is a 409 already_returned (12.1602ms)
✖ a late return adds 150% of the daily rate for each late day to the total (10.3577ms)
ℹ tests 32
ℹ pass 18
ℹ fail 14
ℹ duration_ms 662.6565
```
Then read one failure block as a detective would (stack frames trimmed):
```text
test at test\cars.test.js:42:1
✖ category filter matches the whole category: van does not include minivan (9.4087ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
  + actual - expected

    [
  +   'car-09',
  +   'car-10',
      'car-11',
      'car-12'
    ]

test at test\rentals.test.js:119:1
✖ rejects a booking that fully contains an existing one (14.091ms)
  AssertionError [ERR_ASSERTION]: a long booking cannot swallow a shorter one

  201 !== 409
```
* `test at test\cars.test.js:42:1` is where to open the test; read what request it sends.
* `+ actual - expected`: two extra ids, `car-09` and `car-10`, are the minivans.
* The optional third argument of `assert` (`a long booking cannot swallow a shorter one`) is the
  business rule in words; `201 !== 409` is "accepted" where "conflict" was expected.

Group the 14 by area, and say the grouping out loud:

| Area | Red tests | First suspicion |
|---|---|---|
| Car search (`GET /cars`) | 2 category, 1 second page, 1 from/to | predicate, types, overlap |
| Booking (`POST /rentals`) | fully contains, randomized, 7-day price | overlap, discount boundary |
| Pricing (unit tests) | 7-day quote, 2 x `lateFee` | boundary, unfinished function |
| Return flow | listed as returned, rent again, return twice, late total | not stored, `lateFee` |

Reproduce a ticket or two first (the README's `Get` / `Post` helpers), then budget your time:
orient 5, A + B + D 10, E 10, C 15, F 10, verify and wrap up 10.

## Part 1 — Debugging (tickets A–E)
Real runs, with the fixes applied in this order (`ℹ pass` / `ℹ fail` are the runner's own summary
lines after each fix):

| After fixing | Pass | Fail | Newly green |
|---|---|---|---|
| (starter) | 18 | 14 | |
| A category | 20 | 12 | both category tests |
| B paging | 21 | 11 | `second page of five…` |
| D discount | 23 | 9 | `quote: seven days…`, `a seven-day booking…` |
| E persistence | 26 | 6 | `listed as returned…`, `rented again…`, `…twice is a 409…` |
| C overlap | 29 | 3 | `from/to hides a car…inside…`, `fully contains…`, `randomized…` |
| F lateFee (Part 2) | 32 | 0 | the 3 `lateFee` / late-return tests |

**Why E before C.** `a returned car can be rented again for dates inside the old booking` looks like
an overlap bug, but it is not: after fixing only C, 11 tests are still red and this one is among
them. It turns green only when E is fixed, because the returned rental is still `active` in the
store. Fix the independent one-liners first, then the bug that hides a second bug.

### A — Category filter (`src/routes/cars.js`)
* **Symptom:** `category=van` also returns the Carnival and Pacifica; `category=SUV` returns `[]`.
* **Hypothesis:** the filter is not an equality test: a substring test explains the first symptom,
  a missing case fold the second.
* **Confirm:** `Get "/cars?category=van"` lists `car-09` and `car-10` (category `minivan`);
  `routes/cars.js:47` reads `car.category.includes(category)`.
* **Root cause:** `String.prototype.includes` is a substring match, and it is case-sensitive.
* **Fix:**
  ```diff
  -      .filter((car) => !category || car.category.includes(category))
  +      .filter((car) => !category || car.category.toLowerCase() === category.toLowerCase())
  ```
* **Lesson:** two symptoms, one wrong comparison. When you touch a filter, test its neighbours:
  `van`, `Van`, `suv`, `SUV`.

### B — Paging fields are strings (`src/routes/cars.js`)
* **Symptom:** `"page":"2","pageSize":"5","total":13,"nextPage":"21"`; on the staff page, Next goes
  to "Page 11" and the table empties.
* **Hypothesis:** a type problem, strings where numbers are expected, with `+` concatenating them:
  `"2" + 1` is `"21"`, and from page 1 `"1" + 1` is `"11"`, the page the Next button asks for.
* **Confirm:** the quoted numbers in the raw JSON, and `"nextPage": "11"` in the page's Request log.
  In `readPaging` the regex *checks* the strings but never converts them.
* **Root cause:** query-string values are always strings. `(page - 1) * pageSize` works by coercion,
  so the items were right and the bug stayed hidden; `page + 1` and the echoed fields were wrong.
* **Fix:**
  ```diff
  -  return { page, pageSize };
  +  return { page: Number(page), pageSize: Number(pageSize) };
  ```
* **Lesson:** convert once, where input enters, not at each use. Patching `nextPage` alone or the
  page's JavaScript leaves the API lying to every other client.

### D — A week-long rental is not discounted (`src/services/pricing.js`)
* **Symptom:** 7 days at 5000 is charged 35000; expected 31500.
* **Hypothesis:** a boundary operator: "10% off for a week or longer" means `days >= 7`.
* **Confirm:** 3, 6, 8 and 14 days already pass; only the exact 7-day quote fails
  (`35000 !== 31500`). `pricing.js:11` reads `days > DISCOUNT_THRESHOLD_DAYS`.
* **Fix:**
  ```diff
  -  if (days > DISCOUNT_THRESHOLD_DAYS) {
  +  if (days >= DISCOUNT_THRESHOLD_DAYS) {
  ```
* **Lesson:** read `>` vs `>=` off the sentence of the requirement, then test n-1, n and n+1. One
  cause turned the unit test and the HTTP test green together.

### E — The return is never stored (`src/routes/rentals.js`)
* **Symptom:** the return answers `"status":"returned"`, yet `GET /customers/cust-1/rentals` still
  says `"status":"active"`; the car stays blocked; a second return succeeds. Three symptoms, all
  *reads after the write*.
* **Hypothesis:** the handler computes the new state and answers with it without saving it.
* **Confirm:** run the return and then the list (README block): the response is right, the list is
  not. The handler ends with `const returned = { ...rental, status: 'returned', … }` and
  `res.json(returned)`. `rental` came from `db.rentals.get`, a `structuredClone`: there is no shared
  object to "mutate"; only `update` writes.
* **Fix:**
  ```diff
       };
  +    db.rentals.update(returned);
       res.json(returned);
  ```
* **Lesson:** a correct *response* does not prove a correct *state*. After every write endpoint,
  check with a second request. Do not "fix" this by editing the store's cloning (trap 7 below).

### C — The same car is booked twice (`src/services/availability.js`)
* **Symptom:** with `car-01` booked 2026-03-10..03-12, a booking 2026-03-05..03-20 gets `201`
  (starter output: `"totalPriceCents":47250` then `HTTP 201`), and
  `GET /cars?from=2026-03-01&to=2026-03-28` still lists `car-01` (`total` 13; the solution says 12).
* **Hypothesis:** both endpoints call `isCarAvailable`, so one wrong predicate explains both. The
  red tests use a range that *surrounds* the existing booking, so that case is probably missing.
* **Confirm:** do not enumerate by eye; write the positions down as a table-driven test. On the
  starter only `contains the existing one` fails, the other six pass:
  ```js
  // Existing rental of car-01: [2026-03-10, 2026-03-12).
  const positions = [
    ['identical', '2026-03-10', '2026-03-12', 409],
    ['contains the existing one', '2026-03-05', '2026-03-20', 409],
    ['inside the existing one', '2026-03-10', '2026-03-11', 409],
    ['straddles its start', '2026-03-08', '2026-03-11', 409],
    ['straddles its end', '2026-03-11', '2026-03-14', 409],
    ['back-to-back before', '2026-03-08', '2026-03-10', 201],
    ['back-to-back after', '2026-03-12', '2026-03-15', 201],
  ];

  for (const [name, startDate, endDate, expected] of positions) {
    test(`second booking ${name}: ${expected}`, async (t) => {
      const { post, close } = await startTestServer();
      t.after(close);
      await book(post, 'car-01', '2026-03-10', '2026-03-12');

      const body = { carId: 'car-01', customerId: 'cust-2', startDate, endDate };
      const { status } = await post('/rentals', body);

      assert.equal(status, expected, `${startDate}..${endDate}`);
    });
  }
  ```
* **Root cause:** `availability.js:5-7` only tests whether the new start or the new end lies inside
  an existing rental. A new range that starts before *and* ends after the old one satisfies neither:
  ```js
  const startsDuring = start >= rental.startDate && start < rental.endDate;
  const endsDuring = end > rental.startDate && end <= rental.endDate;
  return startsDuring || endsDuring;
  ```
* **Fix:**
  ```diff
  -    const startsDuring = start >= rental.startDate && start < rental.endDate;
  -    const endsDuring = end > rental.startDate && end <= rental.endDate;
  -    return startsDuring || endsDuring;
  +    // Half-open ranges overlap exactly when each one starts before the other ends.
  +    return rental.startDate < end && start < rental.endDate;
  ```
* **Lesson:** state the rule, then write the code: two half-open ranges overlap iff each starts
  before the other ends. Enumerating "start inside or end inside" forgets a case; the strict `<`
  keeps back-to-back legal. The randomized test (seed 2026, 120 attempts, a set of taken days as the
  oracle) is how you catch such gaps without enumerating: on the starter it fails with
  `2026-06-03..2026-06-11: expected 409, got 201`.

## Part 2 — Feature: `lateFee` (ticket F)
**Requirement.** `lateFee(rental, returnedOn)` returns integer cents: 150% of the rental's daily
rate for each whole day after `rental.endDate`. On or before the end date it is 0; an early return
is not refunded. The route already stores the result as `lateFeeCents` and adds it to
`totalChargedCents`, so only the stub changes.

**Decisions and edge cases.**
* Rate: the rental's own `dailyRateCents` (copied at booking), not the car's current rate. The test
  `lateFee: uses the daily rate stored on the rental` pins this.
* Days: `daysBetween(rental.endDate, returnedOn)`. The end date itself is the agreed return day (0
  late days); the day after is 1. Early returns give a negative number, hence `Math.max(0, …)`.
* Money: multiply first, divide by 100 last, round once. Say the rounding rule: 3333 x 150% is
  4999.5, which becomes 5000 (half up).
* Not here: validating `returnedOn`; the route already rejects bad dates and dates before the start.

**Code** (`src/services/pricing.js`; `LATE_FEE_PERCENT` is 150, already declared in the starter):
```js
/** Late fee in cents: 150% of the booked daily rate for each day past the agreed end date. */
export function lateFee(rental, returnedOn) {
  const lateDays = Math.max(0, daysBetween(rental.endDate, returnedOn));
  return Math.round((rental.dailyRateCents * LATE_FEE_PERCENT * lateDays) / 100);
}
```
**Complexity:** O(1). **Check by hand:** `car-01` costs 3500 a day, `endDate` 2026-03-12, returned
2026-03-15: 3 late days x 5250 = 15750, so `totalChargedCents` is 7000 + 15750 = 22750. The solution
server prints exactly `"lateFeeCents":15750,"totalChargedCents":22750`.

**Tests I would add** (to `test/pricing.test.js`, which already defines `rentalDue`; both pass on
the solution and fail on the starter, as does the `contains the existing one` row of the overlap
table in ticket C):
```js
test('lateFee: a half cent rounds to a whole cent', () => {
  assert.equal(lateFee(rentalDue('2026-03-13', 3333), '2026-03-14'), 5000, '3333 x 150% = 4999.5');
});

test('lateFee: counts the leap day', () => {
  assert.equal(lateFee(rentalDue('2028-02-28'), '2028-03-01'), 15000, 'Feb 29 and Mar 1 are late');
});
```

## Part 3 — Prove you did not break anything
There is nothing to optimize here, so the second skill is regression safety:
* **Never let the green count drop.** Run the suite after each fix: 18 → 20 → 21 → 23 → 26 → 29 → 32
  passing. The 18 tests that were green at the start (validation, 404s, back-to-back bookings, the
  last page) are the regression guard; a red one means your change has collateral damage.
* **Re-run the reproduction.** On the solution the README block prints `"nextPage":3` (a number), a
  `409` `car_unavailable` for the booking that swallows the first one, and a customer list in which
  the rental is `returned`.
* **Read your own diff and ask who else calls what you changed:** `isCarAvailable` has two callers,
  `quote` one, `readPaging` one. The whole fix is 4 files: 8 lines out, 8 lines in.
* **Add the tests above** and keep the original tests untouched.
* **Fail fast.** The test helper aborts every request after 2 s. If a handler never answers (the
  return handler without its `res.json`), 5 tests fail at about 2 s each with
  `TimeoutError: The operation was aborted due to timeout` instead of hanging the run. Keep your
  prompts and the output you paste just as short.
* Final state: `ℹ tests 32`, `ℹ pass 32`, `ℹ fail 0`, about 1 s.

## Using the AI assistant on this problem
| Step | Delegate to the assistant | Keep for yourself |
|---|---|---|
| Orient | Summarize the request flow of one endpoint | Group the red tests; choose the order |
| Reproduce | Write the `curl.exe` call | Run it and read the raw JSON |
| Hypothesize | List ways a predicate can be wrong | Pick the one the evidence supports |
| Fix | One small, named change at a time | Read every line of the diff |
| Edge cases | Brainstorm boundary inputs | Decide expected values from the spec |
| Verify | Review the diff for other callers | Run the suite and the reproduction |
| Wrap up | Draft the summary | State what is fixed and what is not |

**Bad vs good prompts**
```text
BAD:  make the failing tests pass
GOOD: `node --test` fails "category filter matches the whole category: van does not include
      minivan": GET /cars?category=van also returns car-09 and car-10 (category "minivan").
      Look only at the GET / handler in src/routes/cars.js. What does the category filter
      compare, and what should it compare? Propose the smallest change. Do not edit test/ or
      the seed data in src/db.js.
```
```text
BAD:  isCarAvailable is wrong, rewrite it
GOOD: isCarAvailable(db, carId, start, end) in src/services/availability.js must be true when no
      ACTIVE rental of the car overlaps [start, end). Ranges are half-open: a rental ending on
      the day another starts does not overlap. Before changing anything, take these positions of
      a new range against an existing one - identical, contains, inside, straddles the start,
      straddles the end, back-to-back before, back-to-back after - and say for each whether the
      current code answers correctly.
```
```text
BAD:  fix the return endpoint
GOOD: You may not write code. Trace POST /rentals/:id/return from the route to the store. Give
      file:line for (1) where the updated rental object is created and (2) every place it is
      written to db.rentals. If there is no such place, say so.
```
```text
BAD:  implement lateFee
GOOD: Implement lateFee(rental, returnedOn) in src/services/pricing.js. Integer cents. Fee = 150%
      of rental.dailyRateCents (the LATE_FEE_PERCENT constant) for each whole day after
      rental.endDate; 0 on or before endDate, no refund for early returns. daysBetween from
      dates.js is available. First list 6 test cases with expected values worked out by hand
      (the end date itself, 1 day late, early, month end, an odd daily rate), then the code.
```
```text
BAD:  the Next button goes to page 11, fix the front end
GOOD: On the staff page, clicking Next after page 1 requests page=11. The Request log shows
      GET /cars?pageSize=5&page=1 -> 200 with "nextPage": "11" in the body. Which code builds
      nextPage, and why is it a string? Do not change public/index.html.
```
```text
BAD:  is my fix ok?
GOOD: Review this diff of isCarAvailable: <paste>. Its callers are POST /rentals and
      GET /cars?from&to. For each, say what changes. Give one input, other than the bug I fixed,
      on which old and new code differ. Check ranges that end on the other's start day.
```

**AI traps** (the counts are from real runs: each mistake was applied to the finished solution)
1. **Inclusive overlap, `rental.startDate <= end && start <= rental.endDate`.** It looks "safer",
   but back-to-back bookings now conflict: 29 pass, 3 fail. Red: the `from/to` test that allows
   back-to-back dates, the `back-to-back bookings are allowed…` test, and the randomized test
   (`2026-06-23..2026-06-24: expected 201, got 409`). Catch it by running the whole suite: those
   tests were green when you started.
2. **`car.category.toLowerCase().includes(category.toLowerCase())`.** Fixes `SUV`, still returns the
   minivans for `van`: 1 test red. Re-run both ticket examples.
3. **`Number(page) + 1` for `nextPage` only, or editing `public/index.html`.** `page` and `pageSize`
   stay strings: 1 test red, and every other API client keeps the bug. Look at the raw JSON.
4. **Persisting by mutating what `db.rentals.get` returned** (`rental.status = 'returned'`): the
   same 3 tests stay red as with no fix, because it is a copy. Saving only the status still fails
   the assertion `the list shows the return date`. Ask "where is the write?" and look for `update`.
5. **Changing the data or the tests until green.** Renaming the two `minivan` seed categories makes
   the van test pass while `category filter ignores letter case` stays red, and the substring bug is
   still there; hard-coding `category === 'van'` fails the same case test. `test/` and the seed data
   are off limits; in a real repo `git diff --stat` shows what the assistant touched.
6. **Late fee off by a day or unclamped.** Without `Math.max(0, …)` an early return yields a
   negative fee (2 tests red, e.g. the assertion `two days early`); with `+ 1` day "to be safe" 6
   tests are red. Walk the boundary: end date → 0, one day later → 1 x 150%.
7. **Removing `structuredClone` from `db.js` and mutating the stored row.** All 32 tests pass, yet
   the store no longer protects its rows from callers: a design regression only review catches.
   You own every line you keep, including diffs in files you did not mean to change.

**If the assistant is weak, chat-only or refuses to point at the bug** (the one in the round may be
more restricted than the one you practised with), keep going yourself:
* Trace the request by hand: `Get`/`Post` the symptom, find the route by its path string, and follow
  each call into `services/` and `db.js`. The failing test's line number gives you the request.
* Ask narrower questions ("which file decides X?"); if it will only name files, read them yourself.
* When its answer contradicts the test output, trust the output and ask for a `file:line`.
* Use it as a rubber duck for your hypothesis, and move on after ~8 minutes on one ticket.

## What to say out loud
1. "Thirty-two tests, fourteen red. Before editing I'm grouping them: search, booking, pricing and
   the return flow."
2. "I'll take the independent one-liners first (category, paging types, discount boundary), then
   persistence, then the overlap logic."
3. "`nextPage` is `"21"`, so something concatenates strings: query values are strings and
   `readPaging` validates them but never converts them."
4. "I'll ask the assistant which function decides availability and how it treats a range that
   contains an existing booking. I want a list of cases, not a rewrite."
5. "That suggestion uses `<=`. With half-open ranges that blocks back-to-back bookings, which a
   passing test forbids, so I'm using strict `<` on both sides."
6. "Returned cars still look rented because the handler replies with the new state but never saves
   it. That is persistence, not overlap, so I fix it first and re-run."
7. "All 32 pass. I also re-ran the curl reproduction: the second booking is a 409 `car_unavailable`
   and the late return is charged 3 x 150%."
8. "Availability scans every rental, so it is O(rentals) per call; fine here, with 100k rentals I
   would index by car."
9. "With more time: a tested paging helper, the table-driven overlap test and the rounding tests,
   and in a real database an exclusion constraint so booking is atomic."

## Likely follow-ups from the interviewer
* **Is there a race when two people book the same car at once?** Not here: handlers are
  synchronous, so the check and the insert run without another request interleaving. With an
  `await` between them, or a real database, there is one: use a transaction plus an exclusion
  constraint (Postgres `EXCLUDE USING gist` on car and date range, needs `btree_gist`) and map the
  violation to `409`.
* **Make `POST /rentals` safe to retry.** Accept an `Idempotency-Key` header, store key → response,
  and replay the stored `201` on a repeat instead of a `409` caused by the first call.
* **100k rentals?** Today every check scans all rentals and the search multiplies that by the
  number of cars. Index rentals by `carId` (sorted by start, check the neighbours) or let the
  database do it with an index on `(car_id, start_date, end_date)` and one `NOT EXISTS` query.
* **Why integer cents?** Floats cannot hold most decimals exactly (`0.1 + 0.2`), so totals drift;
  integers add exactly and are rounded once, where the business rule says.
* **Why half-open ranges?** The return day is the next pickup day, so back-to-back rentals touch.
  With half-open ranges touching is legal and overlap is two strict comparisons.
* **Hourly rentals or time zones?** Store UTC instants, keep `[start, end)`, turn `daysBetween` into
  an explicit billing rule (for example started 24-hour blocks) and never assume a day is 24 h.
* **Cursor pagination?** Replace `page` by an opaque cursor (the last id) that the page stores and
  sends back instead of computing `page + 1`; it also avoids skipped rows when cars are inserted.

## Self-check rubric
| Area | You did it if… | Done |
|---|---|---|
| Problem solving | Grouped the 14 failures by area first; saw that E hides behind C | ☐ |
| Problem solving | Fixed one root cause per ticket, not one symptom per test | ☐ |
| Code quality | The diff is small, in the existing style, with `Number()` at the edge | ☐ |
| Code quality | Tests, seed data, routes and JSON shapes are untouched | ☐ |
| Verification | Reproduced each symptom first; ran the suite after every fix | ☐ |
| Verification | Tested boundaries: 6/7/8 days, end date, back-to-back, contains | ☐ |
| Communication | Stated a plan and a hypothesis; moved on when stuck | ☐ |
| Communication | Explained the half-open overlap rule in one sentence | ☐ |
| AI collaboration | Small prompts with the failing output; read every suggestion | ☐ |
| AI collaboration | Rejected `<=`, `includes`, UI patches and test/seed edits | ☐ |

## Reference solution map
| File in `solution/` | What changed vs `starter/` |
|---|---|
| `src/routes/cars.js` | A: whole-category, case-insensitive match; B: `Number()` paging |
| `src/services/availability.js` | C: half-open overlap rule |
| `src/services/pricing.js` | D: `>=` discount boundary; F: `lateFee` implemented |
| `src/routes/rentals.js` | E: `db.rentals.update(returned)` before replying |
| everything else | identical: `test/`, `db.js`, `dates.js`, `public/`, `package*.json` |

Verify: from `solution/` run `npm install` and `npm test` → `ℹ pass 32`, `ℹ fail 0`.
