# Playbook: how to work an AI-assisted coding round

The exercises train the *skills*; this page is the reference for the method. New here? Read [MASTER-SOLUTION.md](MASTER-SOLUTION.md) first:
it goes through one question from the first minute to the last. Then read this page once and use its checklists while you practise.

## 0. The one-paragraph version

In these rounds the interviewer is not testing whether the AI can solve the problem. It usually can. They are watching **you**:
do you read the code before prompting, form a hypothesis before asking for a fix, keep the AI on a short leash, check what it
gives you, and explain your decisions? Treat the assistant like a fast but over-confident junior colleague: give it narrow tasks
with context, review everything, run the tests, and own every line you keep.

## 1. The shape of a 60-minute round

Most reported rounds are one multi-file project in three parts that build on each other. You are usually **not expected to
finish all of it**; a clean, verified Part 2 beats a rushed, unverified Part 3.

| Minutes | Part | What good looks like |
|---|---|---|
| 0 - 5 | **Orient** | Read the file tree and the *names* of the tests, run the tests, note the shape of the failures. Ask clarifying questions. Say your plan out loud. |
| 5 - 20 | **Part 1: fix bugs** | Small, non-algorithmic bugs (wrong operator, off-by-one, one-sided check). One cause at a time, re-run everything after each fix. |
| 20 - 45 | **Part 2: build the feature** | Restate requirements, state the approach and complexity *before* coding, then implement with tests running. |
| 45 - 55 | **Part 3: optimize** | Measure or reason about cost first, name the bottleneck, then change the algorithm, not the micro-details. |
| 55 - 60 | **Wrap up** | Summarize what you changed, what you verified, what you would do next. Say what you did *not* check. |

Amazon-style assessments are different: a list of bug reports or tests, partial credit per passing test, and an assistant that may
point at the right file without writing the fix. Same loop, less narration.

**Other shapes of the round.** Ask which one you will get, because the hour is spent differently:

| Shape | What you get | A plan for the hour | Practise with |
|---|---|---|---|
| Review pull requests | Four open changes, all green | 5 min rules and layout, 30 min reviews (8 each), 15 min fix one, 10 min wrap up | 11 |
| Bug squash, no AI | An unfamiliar library, failing tests, a few planted bugs | 5 min group the failures, 45 min fix them one group at a time (park one after 15 min), 10 min explain | 13 |
| Build an agent loop | Tools and a model API, or a fake one | 10 min repair the loop, 20 min errors, limits and approval, 25 min make it faster and cheaper | 12 |
| Full-stack bug, then a feature | An app too large to read | 20 min reproduce, follow the value, fix; 20 min feature; talk while the assistant works | 14 |
| Match recorded results | Data, an engine, a file of expected answers | 10 min group the mismatches, 25 min one hypothesis per group, then generalize | 15 |

## 2. The loop: do this for every change

```mermaid
flowchart LR
    A[Orient] --> B[Reproduce]
    B --> C[Hypothesis]
    C --> D[Delegate small or write it yourself]
    D --> E[Review the diff]
    E --> F[Verify with tests and your own check]
    F --> G[Explain]
    G --> B
```

1. **Orient.** Which files are data model, which are logic, which are tests? What do the test names promise?
2. **Reproduce.** Run the failing test. Read the *message*, not just the count.
3. **Hypothesis.** One sentence: "I think X is wrong because Y." If you cannot say it, you are not ready to prompt.
4. **Delegate small, or just type it.** Ten obvious lines are faster to write than to prompt and review.
5. **Review the diff.** What lines changed? Anything outside the area you asked about? New dependencies, renamed functions, edited tests?
6. **Verify.** Re-run the whole suite. Then one check of your own: a case the tests do not cover.
7. **Explain.** One or two sentences: what was wrong, why this fixes it, what you checked.

## 3. Reading unfamiliar code fast

* Tests first: they are the executable spec. Skim names, then open one or two.
* Find the entry point and follow one call all the way down. Draw (or ask the AI to draw) the call chain, then **verify the drawing** against the code.
* Separate the *data model* from the *logic*. Invariants live in the data model (for example "friendship is symmetric").
* Note units and conventions (seconds vs milliseconds, inclusive vs exclusive ranges, 0- vs 1-based, ordering and tie-break rules).
* Look for the *cost model*: what is expensive here (a network round trip, a database read, a lock)? Performance questions are about that.
* Good orientation prompt: *"List the public functions in these files and what each costs. Do not suggest changes."*

## 4. Debugging like an engineer, not a slot machine

1. **Reproduce** with the smallest input that fails.
2. **Hypothesize** a specific cause.
3. **Confirm** it (a print, an assert, a REPL line, a tiny new test) *before* changing code.
4. **Fix the cause**, not the symptom, and fix it where the invariant is violated (data model, not every caller).
5. **Add a regression test** if the suite did not catch it.
6. **Re-run everything.** Fixes that make other tests go red are information.

Typical planted bugs, so you know what to look for: wrong operator (`|` vs `&`, `and` vs `or`), off-by-one and inclusive/exclusive
boundaries, a check done in only one direction, a value in the wrong unit, mutation of shared state, a missing `await`, a stale
default argument, wrong tie-break order, an incomplete function that returns a placeholder.

## 5. Prompting that works

Four ingredients: **context** (which files and functions), **constraints** (language version, stdlib only, complexity target,
"do not edit tests"), **the exact deliverable** (one function, a diff, a list), and **what to leave to you** (the design choice).

| Situation | Weak prompt | Strong prompt |
|---|---|---|
| Orientation | "Explain this repo." | "Here are `a.py` and `b.py`. List each public function and what it costs. Do not propose changes." |
| Failing test | "Fix the failing tests." | "`test_x` fails with `<exact message>`. Here is function `f`. Which invariant could be violated? Point at the line; do not edit." |
| Implementation | "Write the feature." | "Implement `f(a, b)` in Python 3.9, stdlib only. Inputs/outputs: ... Tie-break: ... Complexity target: O(n log k). Return only the function." |
| Review | "Is this OK?" | "List every call inside a loop that hits the data store and what it costs. Then list edge cases this does not handle." |
| Tests | "Write tests." | "Write 5 more `unittest` cases for `f`: empty input, one element, ties, duplicates, a blocked item. Use the helpers in `tests/helpers.py`." |
| Design choice | "What should I do?" | "Give two designs for X with the trade-off of each in two lines. I will choose." |
| After your own fix | "Does this look right?" | "I changed line 14 from `<` to `<=` because ... Argue against this fix. What input breaks it?" |

Habits that score well:

* Prompt in **small steps** and keep the diff small enough to review in one read.
* **Say your plan before you prompt** ("I will ask for the ranking key only, I will write the loop").
* When the interviewer asks *you* a question, answer it **before** asking the AI (Canva's interviewers ask for exactly this).
* If a fix is one line and you can see it, type it. Re-prompting for a one-line fix is a named red flag.
* Do not paste the whole problem statement; summarise the part that matters, as you would to a colleague.

## 6. Verifying AI output (this is what gets scored)

* **Read every line you keep.** If you cannot explain a line, rewrite it or ask about it before accepting.
* **Run the whole test suite**, not only the test you were fixing.
* **Add one test of your own** for the case you are worried about.
* **Check the diff** for unrelated edits: renamed things, changed signatures, edited tests, deleted checks.
* **Check constraints** the AI tends to ignore: version-specific syntax, "no new dependencies", API compatibility.
* **Check complexity yourself.** AI explanations of Big-O are often confidently wrong; count loops and calls.
* **Try an adversarial input**: empty, one element, ties, duplicates, huge, negative.
* An explanation is not evidence. A test run is.

## 7. Where AI usually goes wrong

| Failure mode | What it looks like | Countermeasure |
|---|---|---|
| Edits the test instead of the code | Tests go green, the diff touches `tests/` | Tell it up front not to edit tests; check the diff |
| Fixes the symptom | Special-case in one caller, root cause remains | Ask "where is the invariant violated?" first |
| Hidden cost from reusing a helper | Correct, but one extra lookup per item | Count calls inside loops; read what helpers do |
| Wrong tie-break or ordering | Passes the example, fails on ties | Write the ordering rule down, test ties explicitly |
| Over-engineering | New classes, interfaces and configuration for a 10-line problem | Ask for the smallest change |
| Silent behaviour change | Changes defaults, return types or error behaviour | Review the diff, run the full suite |
| Hallucinated or version-wrong API | Import error, or a method that does not exist | Run it; prefer the standard library |
| Swallowed errors | `except: pass`, default values that hide failures | Search the diff for broad catches |
| Confident wrong explanation | Fluent paragraph that contradicts the code | Trust the code and the tests |
| Huge diff | 200 lines for a 5-line problem | Ask for a minimal patch, one function at a time |

## 8. Reviewing a change you did not write

You need this for review rounds, and for every patch your own assistant produces. The order matters more than the speed:

1. **The description.** Turn each promise into something you can check ("a limit above 100 is a 400").
2. **The test changes, before the code.** An *edited* expectation is a decision that somebody made for you. New tests show what the author
   thought of; look for what they have in common (one user, one page, no repeated values).
3. **The diff.**
4. **The code around the diff.** Who else calls this? Who else writes this state? Most real problems are in a file that did not change.
5. **One small story per rule** that could break, played with **two** of everything: two users, two tenants, equal timestamps, the second call.
6. **Run the story, then write.** A finding you cannot trigger is a question, not a blocker.

A useful comment has five parts: file and line, when it happens, what the user sees, how you know, what you suggest. Say clearly what blocks the
merge and what is a nit, and approve what is fine even if the diff is large. A false alarm costs as much trust as a missed bug, and assistants
raise them with the same confidence as real ones: ask for a concrete input, run it, and drop the finding if nothing happens.

## 9. Debugging with the assistant off

Some rounds forbid AI (Stripe's bug squash is the best known), and a debugger is faster than prompting for most planted bugs anyway. Learn five
commands for your language before the day:

| You want to | Python (`pdb`) | Node |
|---|---|---|
| Stop at a line while one test runs | `python -m pdb -c "break pkg/file.py:38" -c continue -m unittest discover -s tests -k name` | `node --inspect-brk test/file.test.js`, then attach VS Code or open `chrome://inspect` |
| Stop only when it matters | `break pkg/file.py:38, total > 100` | conditional breakpoint in the editor |
| See a value, see where you are | `p expr`, `pp vars()`, `where` | hover or watch, call stack |
| Step over, into, out | `next`, `step`, `return` | F10, F11, Shift+F11 |
| Stop from inside the code | `breakpoint()` | `debugger;` |

Say what you expect *before* you look at a value; that one habit turns poking around into a visible method. Change one thing at a time, and if a bug
resists for fifteen minutes, say what you have ruled out, park it and take the next group of failures.

## 10. What to say out loud

* *"First I'm reading the test names and running the suite; I'll decide what to look at after that."*
* *"I suspect X because the test shows Y. I'll confirm with a quick check before changing anything."*
* *"I'll ask the assistant for just the helper, and write the main loop myself."*
* *"The suggestion does Z. I don't want that because it changes the API / costs an extra round trip. I'm editing it."*
* *"Tests pass. One more case I want to try: empty input / a tie / a huge input."*
* *"Complexity is O(...) time and O(...) space; the dominant cost is ..."*
* *"With more time I'd ..., and one thing I did not verify is ..."*

Silence for minutes is a bad sign even if you are thinking well. Narrate in short sentences.

## 11. When the assistant is weak, chat-only or restricted

Candidates report assistants that are deliberately limited: chat-only (you paste code in and out), unable to run code, refusing to
write the fix, or just not very good. That changes nothing about what is being assessed. So:

* Use it for what it is good at: explaining a function, drafting a test skeleton, checking an edge case, sanity-checking complexity.
* Do the thinking yourself and keep narrating; do not argue with the tool or burn minutes re-prompting.
* [README.md](README.md) lists the practice modes (AI on, AI off, chat-only, review the AI, mock interviewer). Do the AI-off mode
  at least once on each exercise you struggled with; it is what makes the AI-on rounds fast.

## 12. Patterns interviewers name as weak

* **AI Showcase** (Canva): demonstrating tool tricks instead of solving the task.
* **Feature Marathon** (Canva): accepting AI output quickly to rack up features, with no review.
* **Hands-Off** (Canva): treating the AI as a solution generator and staying passive.
* **Re-prompting for a one-line fix** (reported for Shopify-style rounds): it shows you cannot read the code.
* **Pasting the whole question** into the assistant and pasting the answer back.
* **Not running the tests** or running them only once at the end.
* **Not knowing what your own code does** when the interviewer asks a follow-up.
* **Running out of parts:** a perfect first part and nothing else. Candidates name it as the most common reason for a rejection, together with failing
  the part with the large input. Ask early how big the data will get.
* **Forwarding the assistant's findings** in a review without checking them.

## 13. Complexity cheat sheet

| Situation | Cost |
|---|---|
| BFS or DFS on a graph or grid | `O(V + E)` |
| Search where state = position + a set of keys (k keys) | `O(cells * 2^k)` states |
| Top-k out of n with a heap | `O(n log k)` (a full sort is `O(n log n)`) |
| Hash map or set lookup | `O(1)` average |
| Sorted list with `bisect` | `O(log n)` lookup, `O(n)` insert |
| LRU with hash map + linked list | `O(1)` get and put |
| Sliding window or two pointers | `O(n)` |
| Memoized recursion | number of distinct states x work per state |
| Percentile with one sort | `O(n log n)`; with selection `O(n)` average |

Always ask: **what is the expensive operation here, and how many times do I call it?** (Often the answer is not CPU but I/O: round
trips, queries, locks.)

## 14. Interview-day checklist

**Before the day**

- [ ] Ask the recruiter exactly which rounds allow AI, which tool, which languages, and whether there is a practice environment.
- [ ] Do the practice session if the company offers one (Meta provides a CoderPad practice session).
- [ ] Pick your language and know its test runner, debugger and standard library well.
- [ ] Practise reading code you did not write; practise narrating while typing.
- [ ] Two timed mocks in the same conditions: AI on, and chat-only.

**During**

- [ ] Do not use any outside AI tool unless told to. Only the sanctioned environment.
- [ ] Orient first (names of tests, structure, run the suite), then ask clarifying questions.
- [ ] Say the plan before each prompt; keep prompts narrow; read every diff.
- [ ] Run tests after each change; add at least one test of your own.
- [ ] State complexity and trade-offs unprompted.
- [ ] Keep a running list of what you did not verify and say it at the end.

**After**

- [ ] Write down what you would do differently; add the pattern to your own notes.

## 15. Suggested practice plan

| When | Do |
|---|---|
| Before you start | Read [MASTER-SOLUTION.md](MASTER-SOLUTION.md) and type its small example yourself. |
| Week 1 | Exercises 01, 03, 04, 08 with the AI **on** (60 min each, timer running). Afterwards read the `SOLUTION.md`, fill the self-check table, and note the two weakest rows. |
| Week 2 | 13 with the AI **off** and 11 as a review round, then 02 and 09. |
| Week 3 | 05, 06, 07 and 14 with the AI on. |
| Week 4 | 10, 12, 15, then redo the three exercises you scored worst on: once with the AI **off**, once with a **chat-only** assistant. Compare the time to green. |
| Short on time | The row for your company in the [README](README.md#the-exercises), plus 11 and 13. |
| Anytime | "Review the AI" drill: let the assistant solve an exercise, then review its patch like a pull request, using the traps table in the `SOLUTION.md`. |

After each session answer four questions in writing: *Where did I lose the most time? Which AI suggestion should I have rejected
earlier? What did I fail to verify? What would I say differently out loud?*
