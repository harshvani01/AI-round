# Solution & approach — Maze Keys and Gates

> Spoilers. Try [README.md](README.md) first. Reference code: [./solution/](solution/)

## The approach, step by step

The path for 60 minutes, with the question that leads to each idea. "Red tests" is how many still fail after each fix,
so you can compare. If you are stuck, read only as far as the step you are at. The general method is in
[MASTER-SOLUTION.md](../MASTER-SOLUTION.md).

1. **Look around (minutes 0 to 5).** Read `grid.py` (the map), `solver.py` (the search), then `render.py` (the picture).
   Run the 56 tests: 32 are red. Sort them by message: 11 belong to the three tickets of QA, the other 21 ask for
   arrows, keys and doors, which do not exist yet.
2. **Fix the three tickets in the order 1, 2, 3 (5 to 15).** Each one hides the next: the crash hides the wrong route,
   and the wrong route hides the wrong picture. For each one type the smallest maze that shows it. Red tests: 32, 30,
   23, 21.
3. **One-way tiles (15 to 30).** *Ask yourself: which function decides whether a step is allowed?* `Maze.neighbors`. So
   the rule goes there, and the search stays as it is. Read the rule twice: an arrow limits how you *leave* its tile,
   not how you get onto it. Red: 13.
4. **Keys and doors (30 to 45).** Take a maze with one key and one door and walk through it on paper. You cross the same
   cell twice, first without the key and later with it, and only the second time the door is open. *Ask yourself: what
   do I have to know to decide what is possible from here?* The cell **and** the keys I hold. Search over these pairs,
   and remember which *pairs* you have seen, not which cells. The rest of the breadth-first search stays the same, so
   the first way that reaches the exit is still the shortest one. Red: 0.
5. **Say why it is fast enough (45 to 50).** Six keys give 64 combinations, so there are at most 64 pairs for each cell,
   and each pair is looked at once. Without the memory of what you have seen, the same search is still right, but it
   repeats itself so often that 14 tests fail.
6. **Wrap up (50 to 60).** Add tests of your own: two arrows that point at each other, and an arrow that you enter from
   the side.

## TL;DR

* **Bug 1 (bounds):** `Maze.in_bounds` compares with `<=` against `height` and `width`, so row `height` and column `width` count as inside and `cell()` raises `IndexError`. Fix: `<`.
* **Bug 2 (route lacks the start):** `_trace_back` loops `while cursor != start`, which stops before appending the start. Fix: walk the parent chain until `None`.
* **Bug 3 (picture hides `S` and `X`):** `render_with_path` overwrites every route cell with `*`. Fix: draw only on `FLOOR` cells (an allow-list), so arrows, keys and doors survive in later phases.
* **Fix order 1 → 2 → 3:** each bug hides part of the next, so the failing count goes 32 → 30 → 23 → 21 and some messages change on the way.
* **Phase 2 (one-way tiles):** the rule lives in `Maze.neighbors`: standing on an arrow, the only step considered is its direction. `parse` accepts the four glyphs, `solve` is untouched (21 → 13 failing).
* **Phase 3 insight:** a cell is not the search state; `(cell, keys held as a bitmask)` is. BFS over states, each expanded once, one `parent` dict as visited set and path (13 → 0 failing). At most `V * 2^6` states with `O(1)` work each: 8-14k expansions measured on the 60x60 gauntlets, against a 40k budget.
* **Naive baseline:** a BFS with no visited set is correct but exponential; it fails 14 tests with `search used more than N expansions` (in about 6-8 s) instead of hanging.

## How the code fits together

```mermaid
flowchart LR
    TXT[ASCII text] --> PARSE[Maze.parse] --> MAZE[Maze rows start exit]
    MAZE --> NEI[Maze.neighbors pos keys] --> SOLVE[solve BFS over states]
    SOLVE --> ROUTE[route of cells or None] --> REND[render_with_path]
    MAZE --> REND --> PIC[picture with stars]
```

`grid.py` is the data model: glyphs, parsing, bounds, and the single place that knows which moves are legal (`neighbors`). Every `neighbors` call is also one *expansion* on a counter, the work meter behind the budget tests.
`solver.py` (search) and `render.py` (drawing) only read the maze through that API, so a rule about **moves** goes in `grid.py`, a rule about **which states to visit** in `solver.py`, a rule about **pixels** in `render.py`.

## Step 0 — Orient before you touch anything (first 5 minutes)

Split the 60 minutes the way the README does: Phase 1 ~15 (the first 5 of them orienting), Phase 2 ~15, Phase 3 ~30 (the last 5 for your own tests, timing and wrap-up). Read before you prompt: you cannot review what you have not read.

1. **Read the task.** QA's three tickets are symptoms; Phases 2 and 3 are features.
2. **Read the code in dependency order:** `grid.py` (97 lines: glyphs, `parse`, `cell`, `in_bounds`, `neighbors`), then `solver.py` (36), then `render.py` (17). Bugs like these hide where an index is compared with a size, where a loop decides to stop, and where a write lands on existing data. Note them; fix nothing yet.
3. **Read the test names as a spec** (`ls tests`): each one describes a behaviour.
4. **Run everything once** (from `starter/`) and look at the whole picture:

```text
> python -m unittest discover -s tests
F...F.........FFFFFFFFFFFF.EEEE.FFFF....FFFFF..FFFFF....
[... about 270 lines of tracebacks omitted ...]
Ran 56 tests in 0.191s

FAILED (failures=28, errors=4)
```

56 tests, 32 red, 24 green; the greens are your regression net. The progress line follows file order (`test_grid`, `test_keys_doors`, `test_one_way`, `test_render`, `test_scale`, `test_solver`), so the Phase 2 and 3 files are visibly almost all red. A digest, one header and one message per failure (64 lines instead of 276), is much easier to scan:

```powershell
python -m unittest discover -s tests 2>&1 | Select-String -Pattern '^(FAIL|ERROR): |^(AssertionError|ValueError|IndexError)'
```

Group the 32 failures by **message**, not by file:

| Family | # | Real message (shortened) | Verdict |
|---|---|---|---|
| Crash inside `cell` | 5 | `solve raised IndexError: list index out of range (grid.py:76 in cell)`; `True is not false : (3, 0) is outside the grid` | defect (QA 1) |
| Route does not begin at `S` | 4 | `route starts at (1, 2), not at S (1, 1)`; `6 != 7 : route has the wrong number of cells` | defect (QA 2) |
| Picture hides glyphs | 2 | `row 4: got '#*#####*#', expected '#*#####X#'` | defect (QA 3) |
| `unknown cell` for an arrow | 9 | `Maze.parse rejected the maze: unknown cell '>' at row 1, column 2` (4 of them are the raw `ValueError: unknown cell '^' ...`) | missing feature, Phase 2 (8 tests; the 9th, `test_one_way_tile_on_the_way_to_a_door` in `test_keys_doors.py`, also needs a door, so it is a Phase 3 test) |
| `unknown cell` in the Phase 3 tests | 12 | `Maze.parse rejected the maze: unknown cell 'a' at row 0, column 3` | missing feature, Phase 3 |

## Phase 1 — Debugging: what QA reported

Order: **bug 1, then 2, then 3**, a one-line repro before every edit. The bugs mask each other, so counts and messages move as you fix them (real runs, fixes applied cumulatively; the other orders also end at 21 but show misleading messages on the way):

| After | Failing | `unittest` result | What moved |
|---|---|---|---|
| start | 32 | `failures=28, errors=4` | |
| bug 1 | 30 | `failures=26, errors=4` | The 2 grid tests go green. Three tests that used to crash now say e.g. `route starts at (1, 0), not at S (0, 0)`: bug 2 was behind the crash |
| bug 2 | 23 | `failures=19, errors=4` | 5 solver and 2 scale tests go green. The golden picture now complains about `S` first: `row 1: got '#*..#...#', expected '#S..#...#'`. `S` was only safe while the buggy route never contained it, so bug 3 was behind bug 2 |
| bug 3 | 21 | `failures=17, errors=4` | `test_grid`, `test_solver`, `test_render` fully green; what is left is Phase 2 (8) and Phase 3 (13) |

### Bug 1 — a cell past the edge counts as inside (QA ticket 1)

* **Symptom:** an `IndexError` from `cell()` on some mazes only; `test_cells_past_the_edge_are_out_of_bounds` says `(3, 0) is outside the grid`.
* **Hypothesis:** `neighbors` calls `in_bounds` before `cell`, so `in_bounds` must let a coordinate through that `cell` cannot read. It is not a ragged maze: `parse` rejects those.
* **Confirm** with one-liners before any edit: the crash below, and `Maze.parse('S.\n.X').in_bounds((2, 0))`, which prints `True` for a maze that has only rows 0 and 1 (traceback trimmed: paths shortened, the `<string>` frame and Python 3.12's `^^^` markers dropped):

```text
> python -c "from maze import Maze, solve; print(solve(Maze.parse('S.\n.X')))"
Traceback (most recent call last):
  File "maze\solver.py", line 22, in solve
    for nxt in maze.neighbors(pos):
  File "maze\grid.py", line 95, in neighbors
    if self.in_bounds(nxt) and self.cell(nxt) != WALL:
  File "maze\grid.py", line 76, in cell
    return self.rows[r][c]
IndexError: list index out of range
```

* **Root cause:** `0 <= r <= self.height` admits `r == height`, and the same for the column. Valid indexes are `0 .. height - 1`.
* **Fix:**

```diff
--- a/maze/grid.py
+++ b/maze/grid.py
@@ -80,3 +80,3 @@
         r, c = pos
-        return 0 <= r <= self.height and 0 <= c <= self.width
+        return 0 <= r < self.height and 0 <= c < self.width

```

* **Why it was easy to miss:** most test mazes are wrapped in a ring of walls (`bordered` in `tests/helpers.py`), so a search never expands a border cell and never asks about row `height`; only mazes with open cells on the last row or column crash. And do not patch the symptom: catching `IndexError` in `cell()` and returning `WALL` turns `test_neighbors_never_leave_the_grid` green, but `True is not false : (3, 0) is outside the grid` stays red (tried: 31 still failing).

### Bug 2 — the route does not begin at `S` (QA ticket 2)

* **Symptom:** `route starts at (1, 2), not at S (1, 1)` and `6 != 7 : route has the wrong number of cells`: always exactly one cell short, always the first. (Three more tests show it only after bug 1 is fixed.)
* **Hypothesis:** the search reaches the exit fine and the tail of the route is right, so the loop that walks `parent` back from the exit stops one step early.
* **Confirm:** `python -c "from maze import Maze, solve; print(solve(Maze.parse('####\n#SX#\n####')))"` prints `[(1, 2)]`. `S` is at (1, 1) and is missing.
* **Root cause:** `while cursor != start:` exits as soon as the cursor reaches the start, before appending it.
* **Fix:**

```diff
--- a/maze/solver.py
+++ b/maze/solver.py
@@ -31,3 +31,3 @@
     cursor = goal
-    while cursor != start:
+    while cursor is not None:
         route.append(cursor)
```

* **Lesson:** the root of a BFS tree has parent `None`; walking to that sentinel includes the start by construction (the now unused `start` parameter can go, and the final solution drops it). `route.append(start)` after the loop would pass today, but in Phase 3 the nodes are `(cell, keys)` states and there is no single `start` to compare with. When a test says "starts at", try the smallest case first (`S` next to `X`).

### Bug 3 — the picture hides the start and the exit (QA ticket 3)

* **Symptom:** `row 4: got '#*#####*#', expected '#*#####X#'` and `row 1: got '#****#', expected '#S**X#'`: `*` where `S` and `X` should be.
* **Hypothesis:** `render_with_path` writes `*` for every cell of the route, end points included.
* **Confirm:**

```text
> python -c "from maze import Maze, render_with_path; m = Maze.parse('#####\n#S.X#\n#####'); print(render_with_path(m, [(1, 1), (1, 2), (1, 3)]))"
#####
#***#
#####
```

* **Root cause:** the loop assigns `ROUTE_MARK` unconditionally.
* **Fix:**

```diff
--- a/maze/render.py
+++ b/maze/render.py
@@ -6,3 +6,3 @@

-from .grid import Maze, Pos
+from .grid import FLOOR, Maze, Pos

@@ -15,3 +15,4 @@
     for r, c in path:
-        grid[r][c] = ROUTE_MARK
+        if grid[r][c] == FLOOR:
+            grid[r][c] = ROUTE_MARK
     return "\n".join("".join(row) for row in grid)
```

* **Lesson:** write an **allow-list** (`== FLOOR`), not a deny-list (`not in "SX"`). Phases 2 and 3 add arrows, keys and doors that must stay visible too. A deny-list fix passes every Phase 1 test and then fails two later ones (tried: `row 0: got '#S*****X#', expected '#S*a*A*X#'`).

## Phase 2 — Feature: one-way tiles

**Requirements, restated.** `^ v < >` are floor with a direction: you may step *onto* one from any side but only step *off* it along its arrow; an arrow facing a wall or the edge is a dead end. `parse` accepts exactly those four glyphs (look-alikes such as `V`, `/`, `-` still raise) and the picture keeps the arrow.

**Design decisions and edge cases**

* **Where the rule lives:** in `Maze.neighbors`, which owns "what moves are legal". The tests call `maze.neighbors(pos)` directly, and `solve` needs no change because legality depends only on the cell you stand on.
* **Leave, not enter:** the constraint is on the tile you are *leaving*, and an assistant can easily read it the other way round (see the traps). Hand-check: `##X##` / `#S^##` / `#####` has a 2-move route, because `S` steps onto `^` from the side and leaves it upward.
* **Data-driven, so edge cases come free:** one `ARROWS` dict maps glyph to step, and `VALID_CELLS` is built from it, so the parser and the rule cannot drift apart. An arrow facing a wall or the edge yields no move (a dead end, no special code); chains of arrows work, and arrows survive in the picture thanks to the allow-list from bug 3.

**Code:** the whole change (`solve` and `render` stay as they are):

```diff
--- a/maze/grid.py
+++ b/maze/grid.py
@@ -12,4 +12,5 @@
 EXIT = "X"
+ARROWS = {"^": (-1, 0), "v": (1, 0), "<": (0, -1), ">": (0, 1)}
 STEPS = ((-1, 0), (1, 0), (0, -1), (0, 1))
-VALID_CELLS = frozenset(WALL + FLOOR + START + EXIT)
+VALID_CELLS = frozenset(WALL + FLOOR + START + EXIT + "".join(ARROWS))

@@ -91,4 +92,6 @@
         r, c = pos
+        here = self.cell(pos)
+        steps = (ARROWS[here],) if here in ARROWS else STEPS
         moves = []
-        for dr, dc in STEPS:
+        for dr, dc in steps:
             nxt = (r + dr, c + dc)
```

**Complexity:** unchanged, one dict lookup per expansion. **Result:** `..............FFFFFFFFFFFF................F.............` and `FAILED (failures=13)`: all of `test_one_way.py` is green and the 13 left are Phase 3. **Tests I would add:** the arrow pair and the side-entry arrow at the end of Phase 3.

## Phase 3 — Optimization: keys, doors and the state space

**Requirements, restated.** `a`-`f` are keys: walking onto one picks it up, and it works from the next move. `A`-`F` are walls unless the matching key is held. Keys are never used up. The route must still be a *shortest* one, found within an expansion budget.

### Measure the naive solutions first

Three tempting attempts, each run against the Phase 3 tests (scratch copies of `solution/` where only `solver.py` differs):

* **Keep the Phase 2 `solve`** and teach only `grid.py` the new glyphs. It calls `neighbors(pos)` without keys, so every door is a wall. 11 failures in 0.4 s, e.g. `unexpectedly None : seed=272: expected a route, got None` and `False is not true : expected a route of 12 moves, got 16`. Fast, and the message points at the cause.
* **Carry `(pos, keys)` in the queue but keep a position-only `seen` set.** 7 failures with the same kind of messages: a second visit to a cell, now holding a key, is wrongly refused.
* **The correct but wasteful one:** BFS over `(pos, keys)` with no visited set that copies the path into every queue entry:

```python
from collections import deque


def solve(maze):
    queue = deque([(maze.start, 0, [maze.start])])
    while queue:
        pos, keys, path = queue.popleft()
        if pos == maze.exit:
            return path
        for nxt in maze.neighbors(pos, keys):
            queue.append((nxt, keys | maze.key_bit(nxt), path + [nxt]))
    return None
```

The suite still finishes, because the budget stops every runaway search (the slowest test, the 300x300 field, took about 2 s). The failure digest has lines like `AssertionError: seed=0: search used more than 40000 expansions` and `AssertionError: 80 open cells: search used more than 80 expansions`, and the run ends:

```text
...............FF.F.....F........F........FFFFF.FF..F.F.
Ran 56 tests in 5.722s

FAILED (failures=14)
```

**Count, do not guess.** Crossing an empty field corner to corner, the no-visited-set search made 36 `neighbors` calls on 3x3, 375 on 4x4, 15,870 on 5x6 and 763,300 on 6x8 (13-14 s here), against 8, 15, 29 and 47 for the solution. Without a visited set a cell is re-expanded once per *path* that reaches it: exponential. With one, each state is expanded once: linear.

### The insight

* **A cell is not where the search is.** With key `a` the door `A` is open, without it a wall: one cell reached with different key sets has different futures. The state is `(cell, keys)`, and "visited" must be per *state*, not per cell (a position-only `seen` fails exactly here).
* **Keys as a bitmask `int`:** hashable, `keys | bit` to pick up, `keys & bit` to test a door, at most 2^6 = 64 sets.
* **One `parent` dict** is both the visited set and the path (walk it back to `None`): O(states) memory, no path copies.
* **BFS** keeps its guarantee: states pop in order of distance, so the first pop at the exit is a shortest route. Mark a state visited when you *push* it.

### Code (copied from `solution/maze/`)

`grid.py` gets `KEYS = "abcdef"` and `DOORS = KEYS.upper()` (both added to `VALID_CELLS`), a helper `_bit(letter)` returning `1 << (ord(letter.lower()) - ord("a"))`, so key `a` and door `A` share bit 0, and `Maze.key_bit(pos)`, which returns that bit when `pos` holds a key and 0 otherwise. `neighbors` keeps working with one argument (the Phase 1 and 2 tests call it that way) and gains the door rule:

```python
    def neighbors(self, pos: Pos, keys: int = 0) -> List[Pos]:
        """Return the cells that can be entered in one move from ``pos``.

        ``keys`` is the set of keys held, one bit per letter (bit 0 is ``a``). A one-way
        tile can only be left in the direction it points, and a door can only be
        entered while its key is held. Every call counts as one expansion.
        """
        self.expansions += 1
        if self.expansion_budget is not None and self.expansions > self.expansion_budget:
            raise BudgetExceeded(f"search used more than {self.expansion_budget} expansions")
        r, c = pos
        here = self.cell(pos)
        steps = (ARROWS[here],) if here in ARROWS else STEPS
        moves = []
        for dr, dc in steps:
            nxt = (r + dr, c + dc)
            if not self.in_bounds(nxt):
                continue
            glyph = self.cell(nxt)
            if glyph == WALL:
                continue
            if glyph in DOORS and not keys & _bit(glyph):
                continue
            moves.append(nxt)
        return moves
```

`solver.py`, with the state, the visited check per state and the parent walk (it needs `Tuple` and `State = Tuple[Pos, int]`):

```python
State = Tuple[Pos, int]


def solve(maze: Maze) -> Optional[List[Pos]]:
    """Return a shortest route from the start to the exit, or None if there is none.

    The route lists every cell walked, start and exit included. The search runs over
    states (position, keys held): a cell reached with different keys can lead to
    different places, so it has to be explored once per key set.
    """
    first: State = (maze.start, 0)
    parent: Dict[State, Optional[State]] = {first: None}
    queue = deque([first])
    while queue:
        state = queue.popleft()
        pos, keys = state
        if pos == maze.exit:
            return _trace_back(parent, state)
        for nxt in maze.neighbors(pos, keys):
            nxt_state = (nxt, keys | maze.key_bit(nxt))
            if nxt_state not in parent:
                parent[nxt_state] = state
                queue.append(nxt_state)
    return None


def _trace_back(parent: Dict[State, Optional[State]], state: State) -> List[Pos]:
    route: List[Pos] = []
    cursor: Optional[State] = state
    while cursor is not None:
        route.append(cursor[0])
        cursor = parent[cursor]
    route.reverse()
    return route
```

**Complexity.** At most `V * 2^k` states (k = 6), each expanded once with at most 4 successors: `O(V * 2^k)` time and memory. Measured on the solution: the three 60x60 gauntlets (about 2,570 open cells) have 10,286, 12,428 and 15,676 reachable states and need 8,281, 10,238 and 13,881 expansions, because BFS stops at the exit.

**How the tests check it.** `check_solves` in `tests/helpers.py` parses with an `expansion_budget`, turns `BudgetExceeded` into the one-line `search used more than N expansions`, then validates the route with an independent step checker (legal moves, a door entered only with its key held, arrows left the right way) and an **exact move count**, so a fast but wrong search (DFS, greedy) fails too. Budgets leave at least 2x headroom: gauntlets 8,281 / 10,238 / 13,881 expansions against 40,000, the 300x300 field 89,999 against 200,000, the 99x99 corridor 4,998 against 12,000. `test_each_cell_is_expanded_at_most_once` guards the visited discipline on a plain maze. Time the biggest test alone (`-k` matches exactly that one): `python -m unittest discover -s tests -k test_large_open_field -v` printed `Ran 1 test in 0.332s`; the whole suite takes under a second.

**What the budget cannot see.** It counts expansions, not what each one costs: `list.pop(0)` instead of `deque.popleft()`, or a path copy per state, leave the count unchanged and the suite green. Timed here (best of 3 on a loaded machine; read the ratios): path copies were 2.7x slower on an open 300x300 field (1.59 s against 0.58 s) and 5x slower on 600x600 (14.7 s against 2.96 s), while `pop(0)` was no slower (0.57 s and 2.09 s), plausibly because a grid BFS frontier stays short (my explanation, not measured). Know what your metric measures.

**Tests I would add** (`tests/test_extra.py`; never edit the provided files). All four pass on the solution, and each catches a wrong variant I tried: the arrow pair a search without a visited set (`BudgetExceeded`) or one that ignores arrows (`4 is not None`); the side-entry arrow a rule applied when *entering* (`None != 2`); the key behind the start a position-only `seen` set (`None != 8`); same-letter doors keys that a door uses up (`None != 8`).

```python
import unittest

from maze import Maze, solve


def moves(text):
    route = solve(Maze.parse(text, expansion_budget=10_000))
    return None if route is None else len(route) - 1


class ExtraTests(unittest.TestCase):
    def test_two_arrows_pointing_at_each_other_trap_the_search(self):
        self.assertIsNone(moves("#######\n#S>.<X#\n#######"))

    def test_an_arrow_can_be_entered_from_the_side(self):
        self.assertEqual(moves("##X##\n#S^##\n#####"), 2)

    def test_key_behind_the_start_means_walking_back_through_it(self):
        self.assertEqual(moves("#########\n#a.S.A.X#\n#########"), 8)

    def test_one_key_opens_every_door_of_its_letter(self):
        self.assertEqual(moves("#S.a.A.A.X#"), 8)
```

Random tests print `seed=N`; to see the maze behind one, run `python -c "import sys; sys.path.insert(0, 'tests'); from helpers import random_small_maze; print(random_small_maze(272))"` from `solution/` (also `random_open_maze` and `gauntlet`).

## Using the AI assistant on this problem

| Step | Fine to delegate | Do it yourself |
|---|---|---|
| Orient | "Explain what `neighbors` counts and why", as a cross-check after you have read it | Reading, running the suite, grouping the 32 failures, the plan |
| Each bug | Explaining a traceback; a diff of at most 5 lines once you give it the repro and your hypothesis | The repro, the hypothesis, the root-cause sentence, reading the diff |
| Phase 2 | Typing the `ARROWS` table and the loop change | Where the rule lives; leave versus enter; the edge cases |
| Phase 3 | A first BFS draft *for the state you defined* | The state definition, visited per state, complexity and budget margin |
| Verification | Drafting edge-case tests in a new file | Choosing the cases, running, timing, reading failures, checking `tests/` is untouched |

**Prompts: bad versus good** (in the order you would send them: orient, bug 1, bug 2, Phase 2, Phase 3, tests)

```text
BAD   Here is my repo, fix the failing tests.
GOOD  Context: 60-minute round, a Python maze engine. Attached: grid.py, solver.py, render.py and the failing
      run (56 tests, 32 red). Change nothing yet: in 5 lines say what each file owns and which failures look
      like defects versus a missing feature. I will check every claim against the code.

BAD   IndexError in cell(), make it not crash.
GOOD  solve(Maze.parse('S.\n.X')) raises IndexError in cell() (grid.py:76), reached from neighbors() after
      in_bounds() returned True. Here are both methods. Which comparison lets (2, 0) through a 2x2 grid?
      Answer with the one-line change; do not touch cell().

BAD   The route is wrong, rewrite the BFS.
GOOD  solve returns [(1, 2)] for '####\n#SX#\n####': the start is missing. Here is _trace_back. Which cell does
      the loop drop, and which stop condition still works when nodes become (cell, keys) tuples? Diff only,
      at most 5 changed lines.

BAD   Add one-way tiles.
GOOD  In maze/grid.py only: add one-way tiles ^ v < >, enterable from any side, leavable only along the arrow;
      parse accepts them, look-alikes still raise. Keep neighbors(pos) callable with one argument and leave
      solver.py and the expansion counter alone. Show a diff.

BAD   Add keys and doors and make it fast.
GOOD  Add keys a-f and doors A-F. The search state is (cell, bitmask of keys held); one parent dict is both the
      visited set and the path; use a deque. A door is passable only if its bit is set, a key counts from the
      next move, keys are never consumed. Diff only, and state the complexity.

BAD   Write tests for this.
GOOD  In a NEW file tests/test_extra.py (do not edit the existing tests) add 4 tests: two arrows pointing at
      each other, an arrow entered from the side, a key behind the start, same-letter doors. Assert the exact
      number of moves.
```

**AI traps on this problem** (messages in quotes are from real runs of that wrong variant):

| Trap | What you would see | How to catch it |
|---|---|---|
| Bug 1: "make it safe" with `try/except IndexError` in `cell()` | 31 red; `True is not false : (3, 0) is outside the grid` stays | Ask for the root cause; the bounds test must go green |
| Bug 3: deny-list (`not in "SX"`) instead of `== FLOOR` | Phase 1 green, then 2 red: `row 0: got '#S*****X#', expected '#S*a*A*X#'` | Ask which glyphs exist in the next phases |
| Arrow rule applied when *entering* the tile | 5 red, e.g. `wall ahead: got [(0, 0)], expected []` | Hand-check `##X##` / `#S^##` / `#####`: 2 moves, this variant says `None` |
| `(pos, keys)` states but a position-only `seen` | 7 red: `expected a route of 12 moves, got 16`, `unexpectedly None : seed=0: expected a route, got None` | "Can two visits to one cell have different futures?" Add the key-behind-the-start test |
| Keys in one shared set instead of in the state | 7 red: `'a' not found in set() : step 4: entered door A without its key` | The route checker is independent of your solver; read which step it names |
| No visited set (path copied per entry), or visited marked on pop with duplicates queued | 14 red in about 6-8 s: `seed=0: search used more than 40000 expansions`; the on-pop variant 3 red: `80 open cells: search used more than 80 expansions` | Count expansions on a small open field (763,300 against 47); `test_each_cell_is_expanded_at_most_once`; mark on push |
| Keys consumed by doors, or picked up only when leaving their cell | 2 red each: `unexpectedly None : expected a route, got None`; `expected a route of 5 moves, got 7` | Reread "never used up" and "works from the very next move" |
| DFS or recursion instead of BFS | 7 red: `solve ran into the recursion limit`; `expected a route of 12 moves, got 42` | The exact-length checks; BFS for unweighted shortest paths |
| Edits a test or raises a budget to go green | All green, nothing fixed | Ground rules; the diff must touch only `maze/*.py` and new test files |
| `pop(0)` or a path copy per state | All green; path copies 2.7x-5x slower on big open fields (above), `pop(0)` no slower | Time the biggest test; know what the budget measures |

**If the assistant is weak, chat-only, or will not point at the bug** (some rounds let it name files but not write fixes):

* You are the oracle. Group the messages yourself, run the one-line repros, and ask narrow factual questions any assistant can answer by reading code ("what does `in_bounds((2, 0))` return for a 2x2 maze?").
* If it answers with whole-file rewrites, ask for a diff of at most 5 lines or discard the answer. Never keep code you cannot explain line by line.
* If it defends a wrong cause, show it the evidence once (the failing message, the repro output). A bare "that is wrong, try again" gets you a new guess, not a fix; if it still insists, fix it yourself.
* Use the checkpoints (21, 13, 0 failing) to notice quickly when a suggestion made things worse, and revert it. With no assistant at all the method is identical: tests and repros are the oracle; the AI only saves typing.

## What to say out loud

* *Orientation:* "56 tests, 32 red, five families; three look like defects, two are the Phase 2 and 3 features, and the 24 green tests are my safety net."
* *Hypothesis:* "The `IndexError` comes out of `cell()`, but `neighbors` checks `in_bounds` first, so I suspect `in_bounds` lets row `height` through. I'll confirm that in the REPL before editing."
* *Plan before prompting:* "I'll fix the defects in the order 1, 2, 3 because the crash hides the route bug, and I expect the failures to go 32, 30, 23, 21."
* *Reviewing AI output:* "This diff wraps `cell()` in a try/except. That hides the crash instead of fixing it, and the bounds test would stay red. I'm asking for the one-line change in `in_bounds`."
* *Design:* "The arrow rule restricts where you can leave a tile, so it belongs in `neighbors`, which owns legal moves; the solver stays untouched."
* *State:* "Standing on a cell is not enough: with key `a` the same cell leads to different places, so the state is the cell plus a bitmask of keys, and visited is per state."
* *Complexity:* "At most V times 2^6 states, each expanded once with four moves; measured 8 to 14 thousand expansions against a 40 thousand budget."
* *Verifying and wrap-up:* "I run the whole suite after every change, time the biggest test alone, and add a `test_extra.py` for arrows pointing at each other and same-letter doors. With more time: a property test against a brute-force solver, and A* only if the requirements ask for it."

## Likely follow-ups from the interviewer

* **Why BFS, not DFS? And what if some tiles cost more (mud)?** Moves cost the same, so BFS pops states in order of distance and the first pop at the exit is a shortest route (a recursive DFS returned a 42-move route where 12 was shortest). With weights use Dijkstra, or A* with an admissible heuristic, on the same `(cell, keys)` states.
* **26 keys instead of 6?** At most `V * 2^k` states: 2^26 is 67 million per cell in theory, but only reachable key sets count, and you could search a graph of keys, doors and junctions instead of cells. The glyphs also collide: doors `S` and `X` with start and exit, key `v` with the down arrow.
* **A door that consumes its key? All keys required before leaving?** Consuming makes the state track which keys are still unspent (a count per key if one letter has several doors), and "holding more keys is never worse" stops being true, so the state space grows. Needing all keys changes only the goal test (`pos == exit and keys == mask of all keys`).
* **How do you test performance without wall-clock time?** Count work at the one boundary every solver goes through (`neighbors`), set a budget with at least 2x headroom and raise a dedicated exception: deterministic across machines, fails in milliseconds with a readable message.
* **`deque` or `list.pop(0)`, parent pointers or path copies?** `popleft` is O(1) while `pop(0)` shifts the list (harmless here, the frontier is small). A path copy costs O(length) per state and O(V * L) memory; a parent pointer costs O(1) and O(V).
* **A 10,000 x 10,000 level?** A dict per state will not fit: use a flat `bytearray` or NumPy bitmap indexed by `r * width + c` (times the key set when it matters), generate neighbors on the fly, shrink the frontier with bidirectional BFS or A*, or compress corridors into a graph of junctions, keys and doors.

## Self-check rubric

| Area | Strong signals | Red flags |
|---|---|---|
| Problem solving | Grouped the 32 failures into five families before editing; told defects from missing features; fixed 1, 2, 3 and predicted the counts; named the state `(cell, keys)` before writing the search | Fixing in file order; treating `unknown cell` as a bug; coding Phase 3 before defining the state |
| Code quality | Phase 1 fixes of 1-3 lines; arrow and door rules in `neighbors`, search in `solve`, drawing in `render`; `VALID_CELLS` built from `ARROWS` and `KEYS`; docstrings updated | `try/except` around `cell()`; special-casing `S` and `X`; rules duplicated in `solve`; touching the expansion counter |
| Verification | A repro before every fix; the full suite after every change; 21 → 13 → 0 matched; the biggest test timed; `tests/test_extra.py` added; provided tests untouched | Running only the failing test; "should work" without a run; editing a budget |
| Communication | Plan and hypothesis stated before prompting; narrated how the messages changed; gave complexity and the budget margin | Silent typing; cannot explain a line they kept |
| AI collaboration | Scoped prompts with code and output; diffs reviewed; at least one suggestion rejected with evidence | Pasting the whole repo; accepting whole-file rewrites; "try again" loops |

## Reference solution map

| File in `solution/` | Difference from `starter/` |
|---|---|
| `maze/grid.py` | Bug 1: `in_bounds` uses `<`. Adds `ARROWS`, `KEYS`, `DOORS` (`VALID_CELLS` is built from them), `_bit` and `Maze.key_bit`; `neighbors(pos, keys=0)` applies the arrow and door rules |
| `maze/solver.py` | BFS over `(cell, keys)` states with a `parent` dict; `_trace_back(parent, state)` walks to `None` (bug 2) and drops the `start` parameter |
| `maze/render.py` | Bug 3: marks only `FLOOR` cells |
| `maze/__init__.py`, `tests/` | identical to `starter/` (the tests byte for byte) |

Commands are written as `python` (use `python3` or `py -3` if that is what your machine has). Every output above comes from a real run (Python 3.12, Windows); traceback paths are shortened, timings vary with machine and load, expansion counts do not. The same suites behave identically on Python 3.9 and 3.14.
