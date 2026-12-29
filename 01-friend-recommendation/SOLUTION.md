# Solution & approach — 01 Friend Recommendation

> **Spoilers.** Try [README.md](README.md) first. Reference code: [`solution/`](solution/).

## The approach, step by step

The path for 60 minutes, with the question that leads to each idea. "Red tests" is how many still fail after each fix,
so you can compare. If you are stuck, read only as far as the step you are at. The general method is in
[MASTER-SOLUTION.md](../MASTER-SOLUTION.md).

1. **Look around (minutes 0 to 5).** Read the test names, then `graph.py` (the data), then `recommender.py` (the logic).
   Run the 41 tests: 24 are red, and 17 of them only say that `recommend()` does not exist yet. The other 7 are real
   mistakes. Start with those.
2. **Fix the bugs, the data first (5 to 15).** Everything else reads the friend lists, so a wrong list makes the rest
   look wrong too. *Ask yourself: is this rule true from both sides?* That question finds two of the three bugs: the
   friendship that is stored once and the block that is checked once. For the third one work out one expected number by
   hand: shared friends are those that are in *both* lists. Red tests: 24, 22, 18, 17.
3. **Plan the feature in words (15 to 20).** Who may be suggested? How are they sorted, and what if two of them have the
   same number? What happens for `k = 0`, for a negative `k`, for somebody without friends? Then *ask yourself: who can
   have a friend in common with me at all?* Only the friends of my friends. Nobody else has to be looked at.
4. **Write it (20 to 35).** Go through my friends and their friends, and note for each person which friend led you
   there. Then filter, sort and cut to `k`. If you do not see this shortcut, compare with every user instead. That is
   slower, but it is right, and all tests of Phase 2 turn green.
5. **Make it cheap (35 to 50).** The tests count calls of `friends_of`, not seconds. *Ask yourself: where is such a call
   hidden?* In `is_valid_suggestion`, once for every candidate. Fetch my friends once and pass them in. Now it costs one
   call for me and one for each friend.
6. **Wrap up (50 to 60).** Add one test of your own, for example for a person you reach through two different friends.
   Say what it costs, and what you would do about somebody with five million friends.

## TL;DR

* **Bug 1 (data model):** `SocialGraph.add_friendship` records the friendship one-way (`a → b`). Friendship is undirected,
  so `friends_of(b)` never contains `a`.
* **Bug 2 (scoring):** `mutual_friend_count` returns the size of the **union** of two friend sets (`|`), not the intersection (`&`).
* **Bug 3 (validity):** `is_valid_suggestion` checks "did the user block the candidate?" but not "did the candidate block
  the user?". Blocks are directional; the privacy rule is not.
* **Feature:** friends-of-friends expansion. Collect, per candidate, the friends that lead to them; validate each *distinct*
  candidate once; rank by `(-mutual_count, user_id)`.
* **The Phase-3 insight is about the cost model, not about Python speed:** the scarce resource is *graph round trips*.
  "Scan every user" costs about `2 × users` of them; "start from my friends" costs `1 + len(friends)`.
* **The trap that catches AI (and people):** reusing `is_valid_suggestion` inside the loop silently costs one round trip
  *per candidate*, because the helper re-fetches the user's friend list on every call.
* **Final cost:** `1 + len(friends)` round trips; `O(Σ deg(friend) + C log k)` CPU for `C` distinct candidates.

## How the code fits together

```mermaid
flowchart LR
    Tests[tests] --> Recommender[recommender.py]
    Recommender --> Graph[graph.py SocialGraph]
    Graph --> Meter[round trip metering]
    Meter --> Budget[RoundTripBudgetExceeded]
```

`graph.py` is the data model (and the only place that knows about metering). `recommender.py` is pure logic on top of it:
`is_valid_suggestion` is the eligibility rule, `mutual_friend_count` a scoring helper, `recommend` the product feature.
The tests are the spec, and `helpers.py` holds an obviously-correct brute-force oracle that the randomized tests compare against.

## Step 0 — Orient before you touch anything (first 5 minutes)

1. **List the tests before opening any code.** Names like `test_friendship_is_visible_from_both_sides` already describe
   the intended behaviour. Skim `helpers.py` for how graphs are built (note: each friendship is added **once**).
2. **Read the data model first** (`graph.py`), then the logic (`recommender.py`). Note the three facts that matter:
   friendships are *meant* to be undirected, blocks are directional, and `friends_of` is metered.
3. **Run the tests and read the shape of the failures, not just the count:**

```text
> python -m unittest discover -s tests -v
test_friendship_is_visible_from_both_sides (test_graph.SocialGraphTests.test_friendship_is_visible_from_both_sides) ... FAIL
...
test_ranks_candidates_by_number_of_mutual_friends (test_recommend.RecommendTests.test_ranks_candidates_by_number_of_mutual_friends) ... ERROR
...
test_a_celebrity_query_needs_about_one_round_trip_per_friend (test_scale.LargeGraphTests.test_a_celebrity_query_needs_about_one_round_trip_per_friend) ... ERROR
...
test_counts_only_the_friends_two_users_share (test_scoring.MutualFriendCountTests.test_counts_only_the_friends_two_users_share) ... FAIL
...
test_rejects_a_candidate_who_has_blocked_the_user (test_validity.IsValidSuggestionTests.test_rejects_a_candidate_who_has_blocked_the_user) ... FAIL
...
----------------------------------------------------------------------
Ran 41 tests in 0.364s

FAILED (failures=7, errors=17)
```

(Abridged: the `ok` lines, the other failures and the tracebacks are replaced by `...`. Timing varies by machine.)

Group the red tests by file and the picture is clear:

| File | `FAIL` (wrong behaviour) | `ERROR` (crashed) |
|---|---|---|
| `test_graph.py` | 1 | 0 |
| `test_scoring.py` | 4 | 0 |
| `test_validity.py` | 2 | 0 |
| `test_recommend.py` | 0 | 14 |
| `test_scale.py` | 0 | 3 |

`FAIL` means *wrong behaviour* (that is Phase 1). `ERROR` here is just `NotImplementedError` from the stub `recommend()`
(Phases 2 and 3). **Leave those 17 alone for now** and attack the 7.

What you say out loud: *"7 assertion failures in the data model, scoring and validity tests; 17 errors are the unimplemented
`recommend`. I'll start with the data model because the other helpers depend on it."*

## Phase 1 — Debugging (target: 10–15 minutes)

Method: fix **one** cause, re-run **everything**, read the new count. The count should drop for a reason you can state.

### Bug 1 — friendship is stored one-way

* **Symptom:** `test_friendship_is_visible_from_both_sides` →
  `Items in the second set but not the first: 'ana' : ben should see ana`.
* **Hypothesis:** the structure behind `friends_of` is not symmetric.
* **Confirm:** read `add_friendship` (3 seconds) or poke it in a REPL: after `add_friendship("ana", "ben")`,
  `friends_of("ben")` is `frozenset()`.
* **Root cause / fix** (`social/graph.py`):

```diff
         self._friends[a].add(b)
+        self._friends[b].add(a)
```

* **Why it was easy to miss:** tests that add an edge and query from the *same* side still pass. The bug only shows when you
  read from the other endpoint (`test_rejects_a_friend_who_befriended_the_user_first`, the randomized oracle test).
* **Re-run:** `failures=7 → 5, errors=17`.

### Bug 2 — mutual friends computed with a union

* **Symptom:** `test_counts_only_the_friends_two_users_share` → `AssertionError: 3 != 1`.
* **Hypothesis:** the function counts more than the shared friends. Check by hand with the test data: ana's friends are
  `{cat, dan}`, ben's are `{dan, eve}`: the union has 3 members, the intersection has 1.
* **Fix** (`social/recommender.py`):

```diff
-    return len(graph.friends_of(a) | graph.friends_of(b))
+    return len(graph.friends_of(a) & graph.friends_of(b))
```

* **Lesson:** operators that look alike (`|` / `&`, `and` / `or`, `<` / `<=`) are the classic "small non-algorithmic bug"
  of this round. The *test data* (not the code) is what makes them visible: always compute one expected value by hand.
* **Re-run:** `failures=5 → 1, errors=17`.

### Bug 3 — block checked in one direction only

* **Symptom:** `test_rejects_a_candidate_who_has_blocked_the_user` → `AssertionError: True is not false`.
* **Hypothesis:** blocks are directional (`has_blocked(blocker, blocked)`), but the privacy rule must hold both ways: if
  *they* blocked *me*, I must not be able to find them through suggestions.
* **Fix** (`social/recommender.py`):

```diff
-    if graph.has_blocked(user_id, candidate_id):
+    if graph.has_blocked(user_id, candidate_id) or graph.has_blocked(candidate_id, user_id):
         return False
```

* **Lesson:** when a relation is directional but a rule is symmetric, write the four cases down (A blocked B, B blocked A,
  both, neither) and make sure each has a test.
* **Re-run:** `failures=1 → 0, errors=17`. Phase 1 is done; this is also the moment to say what each test file checks and
  to state the complexity of `is_valid_suggestion` (`O(1)` work plus **one graph round trip** for `friends_of(user_id)`).

> If the interviewer asks "why did you fix `graph.py` first?": the other failures could have been consequences of a broken
> invariant; a broken data model makes every downstream test unreliable evidence.

## Phase 2 — Build `recommend()` (target: 20–25 minutes)

### Restate the requirements in your own words (and ask about what is missing)

* Candidates: valid (`is_valid_suggestion`) **and** at least one mutual friend.
* Ranking: `mutual_count` descending, then `user_id` ascending. Deterministic output.
* `k`: `0 → []`, negative → `ValueError`. Unknown user → `UnknownUserError`. No friends → `[]`.
* Questions worth asking: *"Do blocked users still count as mutual friends for someone else?"* (the README says: no effect on
  mutual counts, blocks only gate who may be suggested) and *"Is there a scale target I should design for?"* (Phase 3 tells you).

### Two reasonable designs

**A. Baseline — compare against everyone** (the one the helpers invite, and a perfectly fine Phase-2 answer):

```python
def recommend(graph, user_id, k=5):
    if k < 0:
        raise ValueError("k must not be negative")
    friends = graph.friends_of(user_id)
    scored = []
    for candidate in graph.users():
        if not is_valid_suggestion(graph, user_id, candidate):
            continue
        shared = friends & graph.friends_of(candidate)
        if shared:
            scored.append(Suggestion(candidate, len(shared), tuple(sorted(shared))))
    scored.sort(key=lambda s: (-s.mutual_count, s.user_id))
    return scored[:k]
```

It passes every Phase 1 and 2 test. Cost: for each of `U` users, `is_valid_suggestion` is one round trip and the
`friends_of(candidate)` call is another, so about **`2U + 1` round trips** per query.

**B. Friends-of-friends expansion.** Anyone with zero mutual friends is excluded anyway, so the only people worth looking at
are the friends of my friends. If you see this immediately, say so and build B directly (that is what strong candidates do);
if not, A is a fine start and the scale test will tell you what to change.

### The reference implementation (design B)

```python
def recommend(graph: SocialGraph, user_id: str, k: int = 5) -> List[Suggestion]:
    """Return up to ``k`` suggestions for ``user_id``, best first.

    Candidates are friends of friends, ranked by number of mutual friends (descending)
    and then by user id (ascending).  Costs ``1 + len(friends)`` graph round trips.
    """
    if k < 0:
        raise ValueError("k must not be negative")
    friends = graph.friends_of(user_id)
    if k == 0 or not friends:
        return []

    mutuals: Dict[str, List[str]] = defaultdict(list)
    for friend in friends:
        for candidate in graph.friends_of(friend):
            mutuals[candidate].append(friend)

    ranked = [
        (-len(shared), candidate)
        for candidate, shared in mutuals.items()
        if is_valid_suggestion(graph, user_id, candidate, friends=friends)
    ]
    return [
        Suggestion(candidate, -negated_count, tuple(sorted(mutuals[candidate])))
        for negated_count, candidate in heapq.nsmallest(k, ranked)
    ]
```

Design notes you can narrate:

* `friends_of(user_id)` is the first graph call, so an unknown user raises `UnknownUserError` before any other work is done.
* The expansion builds `mutuals[candidate] = [the friends that lead to candidate]`. Its length *is* the mutual count, and the
  list *is* the evidence (`mutual_friends`), so no second pass over the graph is needed.
* The expansion also collects the user themselves (every friend's list contains them) and the user's existing friends. That is
  fine: `is_valid_suggestion` removes them, so the eligibility rule lives in **one** place.
* Validation runs once per **distinct** candidate, not once per edge.
* Ranking key `(-count, user_id)` sorts ascending, which gives "highest count first, then smallest id". `heapq.nsmallest(k, ...)`
  is `O(C log k)` instead of sorting all `C` candidates.

### Edge cases to put under test yourself

Candidate reachable through two friends (counted once, evidence lists both); duplicate edges added in both directions;
`k` larger than the number of candidates; a blocked mutual friend; a friend with no other friends; the user themselves showing
up in every friend's friend list (they must never be suggested).

## Phase 3 — Fit the production budget (target: ~15 minutes)

### Step 1: measure, do not guess

The scale test uses the same oracle as Phase 2 but meters the graph. Baseline A is correct, so only the three tests in
`test_scale.py` fail (`FAILED (errors=3)`, the other 38 pass), and they fail fast because the meter raises the moment the budget
is crossed:

```text
ERROR: test_a_celebrity_query_needs_about_one_round_trip_per_friend (test_scale.LargeGraphTests.test_a_celebrity_query_needs_about_one_round_trip_per_friend)
social.graph.RoundTripBudgetExceeded: used 2506 graph round trips, budget is 2505
ERROR: test_ordinary_queries_cost_only_as_much_as_the_users_own_friend_count (test_scale.LargeGraphTests.test_ordinary_queries_cost_only_as_much_as_the_users_own_friend_count)
social.graph.RoundTripBudgetExceeded: used 21 graph round trips, budget is 20
```

(Two of the three tests show the celebrity message; the third is the ordinary user. Lines abridged to the failing test and the
exception.) The budget is `len(friends) + 5`: the ordinary user above has 15 friends, the celebrity 2,500. The run took about
0.7 s because the meter stops the work early instead of letting it finish.

### Step 2: name the cost model out loud

*"Each `friends_of` is a round trip. Baseline A visits every one of the 30,000 users, so it needs about 60,000 round trips
where the budget is about 20 (ordinary user) or 2,505 (celebrity). I should only fetch the user's friends and their friends:
`1 + len(friends)` round trips."*

### Step 3: the trap — an "obvious" fix that is still too slow

A very natural first rewrite is friends-of-friends **plus reusing the existing validity helper** inside the loop:

```python
for friend in friends:
    for candidate in graph.friends_of(friend):
        if is_valid_suggestion(graph, user_id, candidate):   # looks harmless
            mutuals[candidate].append(friend)
```

It is correct and it already expands from the user's friends instead of scanning everyone, but it still fails the same three
tests with the same two messages (`used 21 graph round trips, budget is 20` for the ordinary user, `used 2506 ... budget is 2505`
for the celebrity). Why: `is_valid_suggestion` calls `graph.friends_of(user_id)` on **every call**, so each candidate silently
costs one more round trip. (The AI will happily write this: the helper is right there in the file.)

The fix is to hoist the invariant: fetch the user's friends once and pass them in. The reference solution gives the helper an
optional keyword argument, which keeps one eligibility rule and removes the per-call fetch:

```python
def is_valid_suggestion(
    graph: SocialGraph,
    user_id: str,
    candidate_id: str,
    *,
    friends: Optional[FrozenSet[str]] = None,
) -> bool:
    """Whether ``candidate_id`` may be suggested to ``user_id`` at all.

    Pass ``friends`` (the result of ``graph.friends_of(user_id)``) when checking many
    candidates for the same user, to avoid one graph round trip per candidate.
    """
    if not graph.has_user(candidate_id):
        return False
    if candidate_id == user_id:
        return False
    if friends is None:
        friends = graph.friends_of(user_id)
    if candidate_id in friends:
        return False
    if graph.has_blocked(user_id, candidate_id) or graph.has_blocked(candidate_id, user_id):
        return False
    return True
```

(Alternative: inline the four checks in `recommend`. That is fine, but then the rule is duplicated and can drift. Say which you
chose and why.)

### Complexity of the final solution

| | |
|---|---|
| Graph round trips | `1 + len(friends)` (celebrity with 2,500 friends: 2,501; budget 2,505) |
| CPU time | `O(Σ deg(friend))` for the expansion, `O(C)` validation, `O(C log k)` selection (`C` = distinct candidates) |
| Memory | `O(C + Σ mutual lists)` |

After this step the run ends with `Ran 41 tests in 1.109s` and `OK` (timing varies by machine).

## Using the AI assistant on this problem

| Step | Good things to delegate | Keep for yourself |
|---|---|---|
| Orient | "List the public functions in these two files and the *round-trip cost* of each. Do not suggest changes." (then verify it) | Deciding what the tests are asserting; choosing the first file to fix |
| Phase 1 | Explaining a *single* failing test given the code under it | Forming the hypothesis, choosing where the fix belongs (data model, not call sites) |
| Phase 2 | Boilerplate: `Suggestion` construction, sort keys, extra unit tests for edge cases | The algorithm choice, the tie-break rule, the blocking semantics |
| Phase 3 | "How many round trips does this code make as a function of `len(friends)`?"; generating a second scale scenario | The insight that the cost is round trips and where they hide |
| Review | "What edge cases does this miss?" **after** you have read the diff yourself | Accept / reject |

### Prompts that work (and the weak versions to avoid)

```text
Orientation
✗ "Explain this repo."
✓ "Here are graph.py and recommender.py. List each public function with its cost in graph round trips
   (calls to friends_of). Do not propose changes."

Debugging
✗ "Fix the failing tests."
✓ "test_friendship_is_visible_from_both_sides fails with: Items in the second set but not the first: 'ana'.
   Here is SocialGraph.add_friendship. Which invariant of an undirected friendship could be violated?
   Point at the line; do not edit anything."

Implementation
✗ "Write recommend()."
✓ "Implement recommend(graph, user_id, k=5) for Python 3.9. Take friends = graph.friends_of(user_id) once. For each
   friend, fetch their friends and collect, per candidate, the list of friends leading to it. Keep candidates that
   pass is_valid_suggestion. Rank by (-mutual_count, user_id). Return Suggestion objects with sorted mutual_friends.
   k<0 raises ValueError; k==0 returns []. Keep graph round trips at 1 + len(friends). Return only the function."

Review
✓ "Count graph round trips of this function as a function of len(friends). List every call inside a loop that hits
   the graph, and say what each costs."

Tests
✓ "Write 5 more unittest cases for recommend(): a candidate reachable via two friends, k larger than the number
   of candidates, a blocked mutual friend, duplicate edges added in both directions, a user whose only friend has no
   other friends. Use make_graph from helpers.py."   (then run them; do not trust them unrun)
```

### AI traps specific to this problem

| Trap | How it shows up | How you catch it |
|---|---|---|
| Reusing `is_valid_suggestion` per candidate | Correct results, `RoundTripBudgetExceeded` in Phase 3 | Scale test; ask "count round trips"; read what the helper calls |
| `Counter.most_common(k)` for ranking | Ties come out in insertion order. Here that order comes from iterating a `frozenset` of strings, so it changes between runs (hash randomization) | I ran this variant with `PYTHONHASHSEED=0,1,2`: the randomized oracle test and all three scale tests failed every time, but `test_ties_are_broken_by_user_id` **passed with seed 2 by luck**. A green test that only passes sometimes is a warning, not a result |
| `heapq.nlargest(k, [(count, user_id), ...])` | Among equal counts the **largest** id wins (wrong direction) | Five tests fail on every seed: the oracle test, `test_ties_are_broken_by_user_id` and all three scale tests. Remember `nsmallest` over `(-count, user_id)` |
| "Fixing" bug 1 at the call site (e.g. checking both directions inside `recommend`) | `test_friendship_is_visible_from_both_sides` stays red, and every lookup now needs two round trips | Re-read `test_graph.py`; fix the invariant where it is violated (`add_friendship`) |
| Forgetting that the user appears in their friends' friend lists | The user suggested to themselves | `test_never_suggests_the_user_or_their_friends` |
| Mutating the returned set (`friends.add(user_id)`) | `AttributeError`: `friends_of` returns a `frozenset` | Run the code; the snapshot semantics are tested |
| Making `block()` symmetric | `test_blocks_are_directional` fails; wrong product semantics | Read the test names before accepting a change to the data model |

**If the assistant is weak or restricted** (reported in real rounds: chat-only, refuses to point at bugs, wrong code on easy
problems): everything above is ~10 lines you can write by hand. Keep narrating, use the assistant only for boilerplate and
complexity checks, and do not burn time arguing with it.

## What to say out loud

* *"Before prompting I'll read the data model, the tests and run them: 7 failures, 17 errors from the unimplemented function."*
* *"I suspect `add_friendship`: the test shows `ben` can't see `ana`, so friendship may be stored in only one direction."*
* *"I'll fix the data model first, then re-run: 7 → 5. The remaining ones are scoring and one validity case."*
* *"I'm asking the assistant for just the ranking key and the `Suggestion` construction; I'll write the expansion myself."*
* *"Reading the AI's version: it calls `is_valid_suggestion` inside the loop. That helper fetches the friend list each time, so
  this is one round trip per candidate. I'm going to hoist that."*
* *"Complexity: `1 + len(friends)` round trips, `O(Σ deg(friend))` to expand, `O(C log k)` to pick the top `k`."*
* *"The assistant suggested `most_common`; ties wouldn't follow the `user_id` rule, so I'm using an explicit key."*
* *"With more time I'd add a celebrity cutoff and a batch path that caches friend lists."*

## Likely follow-ups from the interviewer

1. **A friend has 5 million friends. What now?** Expansion through them costs millions of entries and carries little signal.
   Skip or sample friends above a degree threshold, or serve precomputed lists for them. It is a product trade-off: say
   what you would measure (recall of accepted suggestions).
2. **Compute suggestions for every user nightly.** Don't call `recommend` in a loop and refetch the same lists: cache each
   user's friend list for the run (each fetched once, at most `U` round trips) or compute `A²` (mutual counts are matrix
   products) in partitions.
3. **Rank better than mutual count?** Weight each mutual friend by how informative they are (for example `1 / log(deg)`,
   Adamic–Adar), add recency and shared groups, generate candidates with this cheap expansion and re-rank with a model.
4. **Freshness vs cost.** Cache results per user with a short TTL; invalidating on every friendship change fans out to all
   their friends, so prefer TTL plus a cache of adjacency lists.
5. **Privacy.** Listing mutual friends can reveal people who blocked each other or restricted visibility: filter the evidence too.
6. **Why `heapq.nsmallest` instead of sorting?** `O(C log k)` vs `O(C log C)`; for tiny `k` and tens of thousands of
   candidates it is noticeably less work (and it still needs the explicit tie-break key).
7. **How did you decide it was fast enough?** A deterministic cost model (round trips) in a test, plus a wall-clock benchmark
   as a sanity check, because wall-clock numbers on different machines are not comparable.

## Self-check rubric

| Area | You did well if… |
|---|---|
| Problem solving | You named friends-of-friends and the cost model *before* coding; you found where the cost hides (the helper's fetch) |
| Code quality | One home for the eligibility rule; explicit tie-break; no reaching into private attributes; edge cases deliberate |
| Verification | Tests after every step; counts moved for stated reasons (7 → 5 → 1 → 0); you added at least one test of your own |
| Communication | You narrated the plan before prompting and explained what you kept or rejected from the AI |
| AI collaboration | Small, scoped prompts; you caught at least one questionable suggestion; you could rewrite any line by hand |
| Time | Phase 1 ≤ 15 min, Phase 2 done with ≥ 20 min left; you know what you'd do with more time |

## Reference solution map

| File in `solution/` | Change vs `starter/` |
|---|---|
| `social/graph.py` | `add_friendship` also records `b → a` (bug 1) |
| `social/recommender.py` | `&` instead of `\|` (bug 2); block check in both directions plus optional `friends=` argument (bug 3 and the Phase-3 hoist); `recommend()` implemented |
| `tests/` | Identical to `starter/tests/` |
