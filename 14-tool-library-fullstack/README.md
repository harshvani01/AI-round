# 14 · Tool Library (full-stack)

> **Modeled on:** full-stack AI rounds: candidates report that Capital One hands you an unfamiliar full-stack app with
> Claude Code, about 20 minutes to fix a reported bug and about 20 to add a feature, each followed by questions. Uber
> and Instacart rounds with a running front end and back end are reported too ·
> **Language:** Node 22+ (zero dependencies, no build step) · **Difficulty:** Medium–Hard · **Time box:** 75 min ·
> **Skills:** following a value through every layer, caching, out-of-order responses, dates, a feature from the database
> to the page, races, HTML escaping, N+1 queries

## Scenario

The Alder Street Tool Library in Portland, Oregon lends drills and ladders to its neighbours: three tools at a time, two
weeks each. Members use the page at home. Volunteers at the front desk use the same page and can also borrow in the name
of a member. The person who wrote the app has moved to Berlin. You get the code, five tickets and one feature request.
The tickets say what people saw. The cause can be in another layer than the symptom.

## The repo you are given

```
starter/
├── package.json        # npm start, npm test; no dependencies
├── server/
│   ├── index.js        # starts everything: demo data, the API and the files in web/
│   ├── app.js          # createApp({ db, clock }): the routes of the JSON API
│   ├── loans.js        # RULES: borrow, return, who may have one more tool
│   ├── catalog.js      # the tool list with status, borrower and due date
│   ├── db.js           # DATA: in-memory tables with an async API; db.queries counts the queries
│   ├── http.js         # JSON in and out, errors, static files
│   └── seed.js         # demo members, tools and loans
├── web/
│   ├── index.html      # the page
│   ├── main.js         # connects page, store and views; the only file that touches the DOM
│   ├── store.js        # STATE: what the page knows, and its actions; no DOM
│   ├── api.js          # client for the JSON API
│   ├── views.js        # pure functions from state to HTML strings
│   └── dates.js        # writes a due date for the cards
└── test/               # app.test.js (what works today), the tests of each part, helpers.js
```

`server/` and `web/` are about 530 lines: read them before you prompt. The demo has no passwords. The header
`x-member-id` says who is signed in; without a known member the answer is `401 not-signed-in`. The API today:

| Request | Answer |
|---|---|
| `GET /api/members` (needs no header) | `200 { members: [{ id, name, role }] }`; role is `member` or `volunteer` |
| `GET /api/me` | `200 { id, name, role, activeLoans, limit, canBorrow }` |
| `GET /api/tools?q=text` | `200 { tools: [{ id, name, category, status, holder, mine, dueDate }] }`, sorted by name; `q` matches name or category; status is `available` or `on-loan` |
| `POST /api/loans` with `{ toolId, memberId }` | `201 { loan, receipt }`; `memberId` is optional and means the signed-in member; `403 not-allowed` (only volunteers may name somebody else), `409 on-loan`, `409 limit-reached` |
| `POST /api/tools/:id/return` | `200 { receipt }`; `403 not-allowed` (only the borrower or a volunteer), `409 not-on-loan` |

Refusals look like `{ error: { code, message } }`. Unknown ids and addresses answer `404 unknown-tool`,
`404 unknown-member` or `404 unknown-address`; a body that is not JSON answers `400 bad-json`.

## Set up and run the tests

From the `starter/` folder (nothing to install, Node 22 or newer):

```powershell
npm start                       # the app on http://localhost:3000 (set PORT for another port)
node --test "test/*.test.js"    # the tests
$env:LAG = 1500; npm start      # the app on a slow network; other shells: LAG=1500 npm start
```

With `LAG=1500` every answer of the API takes a random time of up to 1500 ms (PowerShell keeps the setting until you run
`Remove-Item Env:LAG`). Restart the server after a change in `server/`; for `web/` reloading the page is enough.

`npm run test:part1` (also `:part2`, `:part3`) runs one part. **Where you start: 50 tests, 29 failing** (`app.test.js`
0 of 19, Part 1 12 of 13, Part 2 15 of 16, Part 3 2 of 2).

## Your task

Plan about 15 minutes for reading, then 25 + 25 + 10 for the three parts. The reported round has about 40 minutes of
coding, so Part 1 plus the server half of Part 2 is a realistic goal for one hour.

### Part 1 — Five tickets (~25 min)

1. **Rosa, volunteer:** "I picked Ama Okafor under *Borrow for* and borrowed the extension ladder. It shows up on MY
   account, not on hers."
2. **Ben, member:** "I brought the drill back and the page said thank you. But it still says that I am at my limit, and
   I cannot borrow the sander. The next morning it worked." (The real server restarts every night and keeps its data. The
   demo starts with fresh data each time, so you cannot repeat the last part.)
3. **Cleo, member:** "When I type fast, the list jumps back to older results. The box says *sander* and I am looking at
   every tool with an *s*."
4. **Dev, member:** "My receipt says the shears are due on 2026-03-16. The card says Sun, Mar 15." (Everybody at the
   desk sees this. The developer in Berlin cannot reproduce it.)
5. **Ama, member:** "The label in the shed says `Folding trestle <pair>`. My card just says `Folding trestle`."

See each ticket on the running page first. Ben starts with three tools. For ticket 3 start the app with `LAG`, type *san*
fast and wait two seconds; it shows about every second time. Ticket 4 may not show on your computer. Then open DevTools
in Chrome or Edge, run *Show Sensors* from the command menu (Ctrl+Shift+P), choose *San Francisco* as the location, reload
the page with DevTools open, and ask yourself why that helps.

Find each cause and fix it where it is, not where it shows. Run all tests after each fix: one ticket can hide another.
This is how it is meant to work:

* A loan belongs to the member it was made for. A tool that is back stops counting against the limit at once.
* The page never goes back in time: what it asked for earlier never replaces something newer, no matter whether typing,
  borrowing or signing in caused the request. This holds for the list, the account and the reason why a list could not be
  loaded, not for receipts and refusals.
* A due date is a day on the calendar (`YYYY-MM-DD`, 14 days after the loan, counted in UTC on the server; that part is
  agreed). Everybody sees the same day on the receipt and on the card.
* Names are text. People type the names of members, tools and categories, and every view shows every name exactly as it
  was typed: `<img src=x onerror=alert(1)>`, `Nuts & bolts`, `R&amp;D` and, inside the attribute `aria-label`,
  `6" bar clamp`.

### Part 2 — The waiting list (~25 min)

Members can stand in line for a tool that is out. The table `waitlist` exists and is empty; its rows are up to you.

| Request | Answer |
|---|---|
| `POST /api/tools/:id/waitlist` | `200 { waiting, myPosition }`: the signed-in member is in line, at the end if they are new |
| `DELETE /api/tools/:id/waitlist` | `200 { waiting, myPosition: null }`: the member is not in line any more |
| `GET /api/tools` | every tool also has `waiting` (members in line), `myPosition` (1 is first, `null` is not in line) and the new status `on-hold` (then `holder` and `dueDate` are `null` and `mine` is `false`, for everybody) |

* **Joining** again keeps the place and adds nobody, also twice at the same moment or during your own hold. The limit of
  three tools does not matter. No line for a tool that is available (`409 tool-available`) or that you have
  (`409 already-yours`). **Leaving** when you are not in line is harmless.
* **On return** the first member in line gets a hold of 48 hours, counted from the return. During the hold only that
  member can borrow the tool, alone or through a volunteer; for everybody else `POST /api/loans` answers `409 on-hold`.
  Borrowing takes the member out of the line.
* **A hold ends** when exactly 48 hours have passed. Its member drops out of the line and the next one gets 48 hours
  *from that moment*, even if nobody visits the site then. Giving up a hold by leaving gives the next member 48 hours
  from now. When the line is empty, the tool is available to everybody. Time comes from `clock()`, never from a timer.

```
Mon 10:00  Ben returns the drill. Cleo is first in line, Dev second. Dev tries to borrow it: 409 on-hold.
Wed 10:00  Cleo did not come. The drill is now on hold for Dev, until Fri 10:00.
Thu 18:00  The first visit since Monday. Dev sees: on-hold, waiting 1, myPosition 1.
Fri 10:00  Dev did not come either: available, waiting 0.
```

**On the page** the store gets the actions `join(toolId)` and `leave(toolId)`. They are always for the signed-in member,
*Borrow for* does not matter. A card in `toolList(state)` shows:

| The tool is | The card says | Buttons (`data-action`) |
|---|---|---|
| available | `Available` | `borrow` |
| on loan to me | `You have it` and the due date | `giveBack` |
| on loan to somebody else | `On loan to Ben Castro` and the due date | `join`, or `leave` if I am in line; volunteers also `giveBack` |
| on hold for me | `On hold for you` | `borrow`, `leave` |
| on hold for somebody else | `On hold for another member` | `join`, or `leave` if I am in line; volunteers also `borrow` |

Add `Waiting: 2` when somebody is in line, and `You are number 2 in line` when I am one of them. New texts follow the rule
for names of Part 1. The page does not tell volunteers who a hold is for: the person at the desk says so, and the server
checks it.

### Part 3 — A cheap list (~10 min)

`GET /api/tools` asks the database about one tool after the other. For 300 tools, 100 of them on loan, the starter needs
402 queries, and the waiting list adds more. The database will move to its own machine soon. Bring one request down to
**at most 8 queries** in total, however many tools there are, with exactly the same answer. The second test of this part
needs the waiting list of Part 2.

## Ground rules

* The AI assistant is allowed and expected. You own every line you keep: be able to explain it.
* Do not edit the existing tests (adding your own is welcome). They use the API above with the receipts and messages it
  sends today, `createApp`, `Database`, `createApi({ fetch, baseUrl })`, `createStore(api)` with its `state`, `formatDay`
  and the exports of `views.js`. Keep those; everything else is yours to change.
* Standard library only, and no timers: holds follow `clock()`, and a search is sent as soon as `search(text)` is called.
* Where the text is silent, ask, or write your assumption down in a file `NOTES.md` or in the commit message.

## What the interviewer is watching

* **Following a value:** do you check it at every step from the page to the database, or guess and patch the screen?
* **Reproducing first:** can you show the problem before you change code, and show that it is gone afterwards?
* **A feature in every layer:** does the rule live on the server, with the page only showing it?
* **Reviewing the assistant:** do you catch a missing `await`, a race, a name that is escaped twice or not at all?
* **Answering questions:** what did you change, what else could break, and what would you do with another day?

## Stretch questions

1. `POST /api/loans` without `memberId` lends to the signed-in member. Is that fallback a good idea? Argue both sides.
2. Two copies of the server run behind a load balancer. What breaks in your solution, and what do you change?
3. The card should also say until when a hold runs. What do you send, and why is that not like the due date?
4. A member wants a message when their hold starts. Holds move on without anybody visiting: who sends it, and when?
5. The library has 30,000 tools. The number of queries is fine now. What is the next problem?

<details>
<summary>Hints (spoilers)</summary>

* Hint 1: Pick the one value that is off in a ticket and write down what it is at every hop: input field, `state`,
  request, handler, table, and back. The cause sits at the first hop where it is not what you expect.
* Hint 2: Ticket 2: what does a restart throw away? Ticket 4: start `node` with the environment variable `TZ` set to
  `America/Los_Angeles` and call `formatDay` there. What kind of value does `new Date('2026-03-16')` give you? Ticket 5:
  look at the card in the Elements tab of DevTools. The missing word is there, but what has the browser made of it?
* Hint 3: Write one pure function "rows of the line + now gives the line as it is now". Use it for reading and before
  every write. It needs no query of its own, which is what Part 3 asks for.

</details>

> Stuck or done? The full approach is in [SOLUTION.md](SOLUTION.md).
