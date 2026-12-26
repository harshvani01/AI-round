# 01 · Friend Recommendation ("People You May Know")

> **Modeled on:** Meta's AI-enabled coding round (60 min, CoderPad, one problem in three phases: fix a bug → build the
> core feature → optimize for larger inputs) · **Language:** Python 3.9+ · **Difficulty:** Medium ·
> **Time box:** 60 min · **Skills:** graph traversal, set operations, top-k selection, cost models, complexity analysis

## Scenario

You have just joined the "People You May Know" team of a social network. The service suggests new friends to a user
by looking at who their friends know. Production data lives in a remote graph store; the codebase you inherit has a small
in-memory stand-in, `SocialGraph`, with one important property: **every `friends_of` call simulates one round trip to
the store**, and production budgets round trips per request.

The feature is half-built. Two helpers exist (`is_valid_suggestion`, `mutual_friend_count`) but QA says they misbehave,
and the headline function, `recommend()`, has not been written yet.

## The repo you are given

```
starter/
├── social/
│   ├── graph.py          # DATA MODEL: SocialGraph (users, friendships, blocks, round-trip metering)
│   └── recommender.py    # LOGIC: Suggestion, mutual_friend_count, is_valid_suggestion, recommend (stub)
└── tests/
    ├── helpers.py        # graph builders, a brute-force oracle, a seeded large-graph generator
    ├── test_graph.py     # data-model tests
    ├── test_scoring.py   # mutual_friend_count
    ├── test_validity.py  # is_valid_suggestion
    ├── test_recommend.py # Phase 2
    └── test_scale.py     # Phase 3
```

## Set up and run the tests

From the `starter/` folder (no dependencies to install):

```powershell
python -m unittest discover -s tests -v
```

If `python` is not on your PATH use `python3`, `py -3`, or `uv run python -m unittest discover -s tests -v`.

**Where you start: 41 tests, 24 failing** (`FAILED (failures=7, errors=17)`).

## Your task

In a real round you would be given the phases one at a time. Pace yourself the same way.

### Phase 1 — Make the existing helpers correct (~10–15 min)

`test_graph.py`, `test_scoring.py` and `test_validity.py` should all pass. There is more than one root cause and they
are not all in the same file. Find and fix the causes, not the symptoms. Do not edit the tests.

Be ready to explain what each test is checking, and the time complexity of `is_valid_suggestion`.

### Phase 2 — Build `recommend()` (~20–25 min)

```python
recommend(graph: SocialGraph, user_id: str, k: int = 5) -> list[Suggestion]
```

Return up to `k` people to suggest to `user_id`, best first.

* **Candidates** are users that pass `is_valid_suggestion` **and** share at least one friend with `user_id`.
* **Ranking:** more mutual friends first; ties broken by `user_id` ascending (the output must be deterministic).
* Each `Suggestion` carries `mutual_count` and `mutual_friends` (a tuple of the shared friends' ids, sorted).
* `k == 0` → `[]`. `k < 0` → `ValueError`. Unknown user → `UnknownUserError`. A user with no friends → `[]`.
* `recommend` must not modify the graph.
* Blocks only decide who may be *suggested*; they do not change who counts as a mutual friend.

Example, with friendships `ana–ben, ana–cat, ben–dan, cat–dan, cat–eve, dan–fay`:

```text
recommend(graph, "ana", k=5)
-> [Suggestion("dan", 2, ("ben", "cat")), Suggestion("eve", 1, ("cat",))]      # fay is three hops away
```

`tests/test_recommend.py` should go green, including a randomized comparison against a brute-force oracle.

### Phase 3 — Make it fit the production budget (~15 min)

The hidden-test equivalent of "large inputs" is `tests/test_scale.py`: a seeded graph of **30,000 users** (about 12
friends each) plus three "celebrity" users with **2,500 friends**. The graph raises `RoundTripBudgetExceeded` as soon as
a query makes more round trips than its allowance, which is how this exercise simulates a time limit without relying on
your machine's speed. Read the test to see the allowance.

Before changing code, say out loud how many round trips your Phase 2 solution makes, as a function of the number of users
and the number of friends. Then make `tests/test_scale.py` pass **without breaking Phases 1–2**.

## Ground rules

* The AI assistant is allowed and expected, as in the real round. You own every line you keep: be able to explain it.
* Run the tests after every small change, not just at the end.
* Do not edit existing tests (adding your own is encouraged). Keep the public function signatures (adding optional
  keyword arguments is fine).
* Read the code and the tests before you prompt anything.
* Use only the public `SocialGraph` API; do not reach into `_friends` / `_blocked`.

## What the interviewer is watching

* **Problem solving:** do you name the approach (friends-of-friends expansion, not "compare against everyone") and its cost
  before coding? Do you notice what the *cost model* is?
* **Code quality:** is the validity rule defined in one place? Are edge cases (`k`, unknown user, ties) deliberate?
* **Verification:** do you run tests after each step, add a case of your own, and check the AI's output rather than trust it?
* **Communication:** do you narrate your plan before prompting and explain what you kept from the AI and why?
* **Debugging method:** hypothesis → confirm with a test or a print → fix the root cause (not the test).
* **Time management:** Phase 1 is a warm-up; do not spend half the hour on it.

## Stretch questions

1. Some celebrities have 5 million friends. What happens to your solution, and what product decision would you propose?
2. Compute suggestions for *all* users in a nightly batch. How do you avoid fetching the same friend list many times?
3. Rank better than "number of mutual friends" (hint: not all mutual friends are equally informative).
4. Suggestions must reflect a new friendship within seconds. Where would you cache, and how would you invalidate?
5. Does listing "mutual friends" leak anything about users who blocked each other?

<details>
<summary>Hints (spoilers)</summary>

* Hint 1: Read `test_graph.py` first. If the data model is wrong, every test built on it can mislead you.
* Hint 2: For Phase 3, count round trips for "check every user in the graph" versus "start from the user's friends".
* Hint 3: If you reuse an existing helper inside a loop, check what *it* costs per call.

</details>

> Stuck or done? The full approach is in [SOLUTION.md](SOLUTION.md).
