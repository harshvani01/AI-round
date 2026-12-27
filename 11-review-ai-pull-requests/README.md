# 11 · Review Four AI Pull Requests

> **Modeled on:** the pull-request review round that candidates report for Anthropic in 2026 (some invitations call it
> "slop review"): about 55 minutes, a repository you have never seen, four open pull requests, an AI assistant allowed.
> First judge all four, then improve one. · **Language:** JavaScript (Node 22+) · **Difficulty:** Medium-Hard · **Time
> box:** 60 min · **Skills:** code review, checking claims, authorization, pagination, error handling, writing for other
> people

## Scenario

You have just joined the team behind Teamdocs, a small API for documents that are shared inside workspaces. In
production it runs as several server processes behind a load balancer. A coding agent worked through the backlog
overnight and opened four pull requests. Each has a confident description, new tests and a green CI. The person who
normally reviews them is on holiday, so today you decide what gets merged.

**Nothing in this exercise fails when you start. That is the point.**

## The repo you are given

```
starter/
├── CONTRIBUTING.md          # the rules a change must respect: read this first
├── REVIEW.md                # the form you fill in
├── prs/
│   ├── 1-paginate-documents.md / .patch
│   ├── 2-read-roles-once.md    / .patch
│   ├── 3-route-table.md        / .patch
│   └── 4-webhook-outages.md    / .patch
├── src/
│   ├── app.js               # createApp(): routes a request to a service, turns errors into status codes
│   ├── documents.js         # list, get, create, import, update, archive
│   ├── members.js           # roles per workspace
│   ├── notifier.js          # posts events to the workspace's webhook
│   ├── store.js             # in-memory database: async, counts queries, optimistic locking by version
│   └── errors.js            # HttpError and friends
└── test/                    # the suite on main, plus helpers.js (one workspace, four people, a clock)
```

About 300 lines of source, no dependencies.

## Set up and run the tests

`node scripts/practice.mjs 11` (in the repo root) makes a practice copy in which **every pull request is a git branch**:

```powershell
node --test "test/*.test.js"                     # main: 29 tests, all passing
git diff --stat main...pr/1-paginate-documents   # what does it touch?
git diff main...pr/1-paginate-documents          # the change itself (its description is prs/1-paginate-documents.md)
git switch pr/1-paginate-documents               # try it out
```

The branches are `pr/1-paginate-documents`, `pr/2-read-roles-once`, `pr/3-route-table` and `pr/4-webhook-outages`. They
are green as well (33, 32, 34 and 32 tests). Without the script: copy `starter/` and run `git apply
prs/1-paginate-documents.patch` in the copy.

## Your task

### Part 1: Review all four (about 35 min)

Fill in `REVIEW.md`. For every pull request write:

1. **What it changes and why**, in your own words, in one or two sentences.
2. **Your verdict:** approve or request changes.
3. **Blocking problems.** Each one names the file and line, the exact situation in which it happens, what the user would
   see, and what you suggest instead. A problem you cannot trigger is a question, not a blocker.
4. **Remarks that should not stop the merge**, marked as nits.

The rules in `CONTRIBUTING.md` are the contract. Not every pull request has to have a blocking problem, and a false
alarm costs the team as much as a missed one. This is the level of detail that is expected (about an imaginary fifth
pull request):

> **Blocking** · `src/export.js:41` · The loop stops at the first empty row (`break`). A sheet with a blank line in the
> middle, like the template we ship, is cut off there and the user gets a shorter file without an error. I ran it with
> 10 rows and row 4 empty: the export has 3 rows. Suggest `continue`, and a test with an empty row in the middle.

### Part 2: Improve one (about 15 min)

Pick one pull request that you did not approve. Switch to its branch and fix it:

* it does what its description promises; if you decide to promise something else, change `prs/N-....md` as well,
* every test that exists on `main` is there unchanged and passes,
* it contains at least one new test that fails on the original pull request,
* what you add on top of the pull request is no larger than the problem needs.

Then run the hidden checks from the root of the AI-round repo (do not read them first, they are in `checks/`):

```powershell
node scripts/check.mjs 11 --pr 1                 # checks the branch that is checked out in your practice copy
```

### Part 3: Wrap up (about 10 min)

Say in which order you would merge the four, what you did not check, and what you would tell the agent (or its owner) so
that the same problems do not come back. With time left, fix a second pull request.

## Ground rules

* The AI assistant is allowed for everything, including the review. You must be able to explain, without it, when each
  problem you report really happens. Expect the question "how do you know?" for every finding.
* Prove a finding before you write it down: a five-line script with `test/helpers.js`, or a failing test.
* Do not change what `main` promises: its tests and `CONTRIBUTING.md` stay as they are.
* Node's standard library only.

## What the interviewer is watching

* **Problem solving:** do you know what each change is for before you judge it, and do you follow the call chain into
  code that is not in the diff?
* **Verification:** is every finding backed by something you ran? Do you check what the description claims?
* **Judgment:** do you separate blocking problems from taste, and is every verdict, also an approval, backed by a
  reason?
* **AI collaboration:** do you give the assistant the rules and the surrounding code, and do you filter its findings
  instead of forwarding them?
* **Communication:** could the author act on your comment without asking back? Is it polite and specific?
* **Code quality:** is your fix easy to review, and does its test describe the real situation?
* **Time management:** four reviews in 35 minutes leave about nine minutes each.

## Stretch questions

<details>
<summary>Five questions for the discussion (they give things away: open them after Part 3)</summary>

1. In which order would you merge the four, and what goes red even though git reports no conflict?
2. A webhook receiver may now get the same event twice. How would you make that harmless, and where should the retries
   run?
3. The list is sorted by `updatedAt`. What does somebody see who pages through it while documents are being edited?
4. How would you make role lookups cheap for the whole API without ever using an outdated role?
5. What would you add to CI, or to the agent's instructions, so that these problems are caught before a human looks?

</details>

<details>
<summary>Hints (spoilers)</summary>

* Hint 1: Look at the changes in `test/` before the changes in `src/`. New tests show what the author thought of.
  Changed tests show what the author decided for you.
* Hint 2: Take the rules one by one and ask "which small story would break this rule?" Then play the story with two
  users, two workspaces or two documents. Most new tests use one of each.
* Hint 3: One of the four can be approved. Prove it instead of guessing: send the same requests to both versions and
  compare the answers.

</details>

> Stuck or done? The full approach is in [SOLUTION.md](SOLUTION.md).
