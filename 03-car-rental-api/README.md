# 03 · Car Rental API

> **Modeled on:** Amazon AI-assisted online assessment (debug a small web app until tests pass) ·
> **Language:** Node 22+ (Express 5) · **Difficulty:** Medium · **Time box:** 60 min ·
> **Skills:** request tracing, interval overlap, query-param types, persistence,
> boundary conditions, regression safety

## Scenario
DriveEasy is a small car-rental company. Its backend is a JSON REST API (Express, in-memory store)
plus one static page that staff use to search cars, rent one and return it. QA has filed six tickets
against the latest build and the test run is red. You have just inherited the service: find out why,
fix the causes, and keep every route that works today working. An AI assistant is built into your
editor.

## The repo you are given
```text
starter/
├── package.json              # express is the only dependency; scripts: start, test
├── public/index.html         # staff page (search, rent, return) to reproduce bugs in a browser
├── src/
│   ├── server.js             # listens on PORT (default 3000)
│   ├── app.js                # createApp({ db }): JSON parsing, routers, JSON 404 and error handler
│   ├── errors.js             # HttpError and the badRequest / notFound / conflict helpers
│   ├── dates.js              # isValidDay, daysBetween for YYYY-MM-DD strings (UTC only)
│   ├── db.js                 # DATA MODEL: in-memory cars / customers / rentals tables + seed data
│   ├── routes/
│   │   ├── cars.js           # GET /cars (filters, paging), GET /cars/:id
│   │   └── rentals.js        # POST /rentals, POST /rentals/:id/return, GET /customers/:id/rentals
│   └── services/
│       ├── availability.js   # isCarAvailable(db, carId, start, end)
│       └── pricing.js        # quote(car, start, end), lateFee(rental, returnedOn)
└── test/
    ├── helpers.js            # startTestServer(): the real app on a free port, fresh db per test
    └── cars.test.js  rentals.test.js  pricing.test.js
```
`db.js` is the data model; request handling and business rules live in `routes/` and `services/`.

## Set up and run the tests
```powershell
cd starter
npm install            # one dependency: express
npm test               # same as: node --test "test/*.test.js"
```
Starting point: **32 tests, 14 failing** (the 18 passing ones guard behavior you must not break).
One file: `node --test test/cars.test.js`. One test:
`node --test --test-name-pattern "late return" "test/*.test.js"`.

## Reproduce it yourself
```powershell
npm start              # API and staff page on http://localhost:3000 (Ctrl+C to stop)
```
Open <http://localhost:3000>: the "Request log" under the tables shows every call the page makes.
The server keeps everything in memory, so restart it to get the seed data back. From a second
PowerShell window (the helpers call `curl.exe`; a bare `curl` is `Invoke-WebRequest` in Windows
PowerShell):
```powershell
function Get($path) { curl.exe -s -w "`nHTTP %{http_code}`n" "http://localhost:3000$path" }
function Post($path, $json) {
  $json | curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:3000$path" `
    -H "content-type: application/json" --data-binary "@-"
}
Get "/cars?category=van"
Get "/cars?page=2&pageSize=5"
Post /rentals `
  '{"carId":"car-01","customerId":"cust-1","startDate":"2026-03-10","endDate":"2026-03-12"}'
Post /rentals `
  '{"carId":"car-01","customerId":"cust-2","startDate":"2026-03-05","endDate":"2026-03-20"}'
Post /rentals/rental-1/return '{"returnedOn":"2026-03-15"}'
Get /customers/cust-1/rentals
```

## Your task
Make all tests pass **without breaking the 18 that pass today**. Every ticket below is covered by at
least one failing test (some by several); the tests call the real app over HTTP.

### What the service must do
* Money is integer cents. Dates are `YYYY-MM-DD` strings (UTC, no time of day).
* A rental occupies `[startDate, endDate)`: the end date is the day the car comes back, so the next
  customer may start on it. Only `active` rentals block a car; a returned rental no longer does.
* Price = `dailyRateCents x days`, minus 10% for 7 or more days, rounded to whole cents. A rental
  stores the daily rate it was booked at.
* Late fee = 150% of that stored daily rate for each day after `endDate`, rounded; never negative,
  and early returns are not refunded. A returned rental keeps `returnedOn`, `lateFeeCents` and
  `totalChargedCents`.
* Errors are JSON `{ "error", "message" }`: `400 invalid_request`, `404 not_found`,
  `409 car_unavailable`, `409 already_returned`.
* `GET /cars?category&seats&from&to&page&pageSize` -> `200 { items, page, pageSize, total,
  nextPage }`. `seats` is a minimum, `from` + `to` keep only cars free for that range, `pageSize` is
  1-50 (default 10), `nextPage` is `null` on the last page. `GET /cars/:id` -> a car or `404`.
* `POST /rentals { carId, customerId, startDate, endDate }` -> `201` rental, or `400` / `404`
  (unknown car or customer) / `409 car_unavailable`.
* `POST /rentals/:id/return { returnedOn }` -> `200` rental with `status: "returned"`, or `404` /
  `400` (bad date, or earlier than `startDate`) / `409 already_returned`.
* `GET /customers/:id/rentals?status=active|returned` -> `200` array ordered by `startDate`, or
  `404` / `400`.

### Ticket A - "Searching for vans shows minivans, and SUV finds nothing"
`GET /cars?category=van` returns the Carnival and Pacifica (minivans) next to the Transit and
Sprinter vans. `GET /cars?category=SUV` returns `"items": []`, while `category=suv` works.
Expected: `category` matches the whole category name, ignoring letter case.

### Ticket B - "The second page of cars is broken"
`GET /cars?page=2&pageSize=5` answers `"page":"2","pageSize":"5","total":13,"nextPage":"21"`. On
the staff page, Next jumps to "Page 11" and the table goes empty. Expected: numbers, and
`nextPage: 3`.

### Ticket C - "The same car was booked twice"
After `car-01` is booked from 2026-03-10 to 2026-03-12, a second booking from 2026-03-05 to
2026-03-20 is accepted (`201`), and `GET /cars?from=2026-03-01&to=2026-03-28` still lists the car
as free. Expected: `409 car_unavailable`, and not listed. A booking that starts on another
booking's end date must stay allowed.

### Ticket D - "A week-long rental is not discounted"
`car-04` costs 5000 cents a day; renting it for exactly 7 days is charged 35000. Marketing promises
10% off for a week or longer, so the expected price is 31500.

### Ticket E - "Returned cars still look rented"
`POST /rentals/:id/return` answers `200` with `"status":"returned"`, yet
`GET /customers/:id/rentals` still lists that rental as `active`. The car cannot be booked again
for the days after it came back, and returning the same rental a second time succeeds instead of
failing with `409 already_returned`.

### Ticket F - "Late returns are not charged"
Returning a rental after its end date always reports `"lateFeeCents":0`. Expected: 150% of the
rental's daily rate for every day after the end date, and nothing extra for an on-time or early
return.

## Ground rules
* The AI assistant is allowed and expected. You own every line you keep: be ready to explain it.
* Read before you prompt, and run the tests after every change.
* Do not edit the existing tests (adding your own is encouraged) and do not change the seed data to
  make a test pass. Routes, status codes, JSON shapes and the `db` object's methods stay as they
  are.
* Fix causes, not symptoms: one wrong input usually means a whole class of inputs is wrong.
* Stuck on one ticket for ~8 minutes? Move on and come back; every passing test counts.
* In the real assessment the assistant may only point at files and not write the fix. Practice both.

## What the interviewer is watching
* **Green without collateral damage:** the graded signal is passing tests; a fix that breaks another
  route costs more than it earns.
* **Reading before prompting:** route -> service -> store traced out loud; failing test names
  grouped by area before any code changes.
* **Reproducing first:** a `curl.exe` call or the staff page shows each symptom before it is fixed.
* **Cause, not symptom:** no special-casing of test inputs; one fix per root cause; boundaries
  (`<` vs `<=`, `>` vs `>=`) reasoned about instead of guessed.
* **AI fluency:** small, specific prompts with the failing output attached; every suggestion read
  and checked against the tests and the neighbouring behavior (back-to-back dates, other filters).
* **Communication and prioritising:** states a plan, names a hypothesis, moves on when stuck, and
  wraps up with what is left and what they would do with more time.

## Stretch questions
* Two requests book the same car at the same moment. Is there a race today, and what would you do
  with a real database?
* Make `POST /rentals` safe to retry (idempotency key). What does the client see on the second call?
* `GET /cars?from&to` filters in memory. What would you index or precompute with 100k rentals?
* The business wants hourly rentals, or a time zone per branch. What changes in `dates.js`, the
  overlap rule and the API?
* Replace `page` / `pageSize` with a cursor. What breaks for the staff page?

<details><summary>Hints (spoilers)</summary>

* Group the 14 failing tests by area before reading any code, and reproduce each ticket with
  `curl.exe` or the staff page. Fix the small local ones (a filter, a type, a boundary) first.
* Two tickets can look like one bug. If a returned car still cannot be rented again, check that the
  return is actually stored before you touch the overlap logic.
* Two half-open ranges `[a, b)` and `[c, d)` overlap exactly when `a < d` and `c < b`. Check your
  rule against: identical, containing, contained, straddling either side, back-to-back either side.

</details>

> Stuck or done? The full approach is in [SOLUTION.md](SOLUTION.md).
