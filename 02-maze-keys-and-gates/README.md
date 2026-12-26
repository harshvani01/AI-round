# 02 · Maze Keys and Gates

> **Modeled on:** Meta AI-enabled coding round (fix → build → optimize) · **Language:** Python 3.9+ ·
> **Difficulty:** Hard · **Time box:** 60 min · **Skills:** BFS shortest path, state-space search,
> position + key bitmask, reading unfamiliar code, off-by-one debugging

## Scenario

You have joined the team behind **Dungeon Runner**, a small text-adventure engine. Every level is an ASCII
maze. The engine parses a level, finds the shortest way from the start `S` to the exit `X`, and draws that
route for the in-game "hint" button. The `maze` package handles plain walls and floors, but QA has found
problems on some levels, and design now wants **one-way tiles**, then **keys and doors**, on much larger
levels. You own the package.

## The repo you are given

```text
starter/
├── maze/                   # the package you change
│   ├── __init__.py         # public API: Maze, BudgetExceeded, solve, render_with_path
│   ├── grid.py             # DATA MODEL: Maze (parse, cell, in_bounds, neighbors), glyphs, work budget
│   ├── solver.py           # LOGIC: solve(maze) -> a shortest route, or None
│   └── render.py           # LOGIC: render_with_path(maze, route) -> the maze as text, route drawn on it
└── tests/                  # standard-library unittest; do not edit, add files of your own
    ├── helpers.py          # maze builders, a seeded generator, shared route checks
    ├── test_grid.py        # bounds, neighbors, parsing
    ├── test_solver.py      # routes through plain mazes
    ├── test_render.py      # route pictures
    ├── test_one_way.py     # Phase 2
    ├── test_keys_doors.py  # Phase 3: the rules
    └── test_scale.py       # Phase 3: the budgets
```

A level is plain text, one row per line, all rows the same width:

| Glyph | Meaning |
|---|---|
| `#` `.` | wall, open floor |
| `S` `X` | the start and the exit (exactly one of each) |
| `^` `v` `<` `>` | one-way tiles (Phase 2) |
| `a`-`f` `A`-`F` | keys and the doors they open (Phase 3) |

Any other glyph makes `Maze.parse` raise `ValueError`. A **route** is the list of `(row, col)` cells walked from
`S` to `X`, both ends included; `solve` returns a shortest one, or `None` when the exit cannot be reached. A move
is one step up, down, left or right.

## Set up and run the tests

Nothing to install: Python 3.9+ and the standard library only. In PowerShell, from this folder:

```powershell
cd starter
python -m unittest discover -s tests -v
```

If `python` is not on your PATH, use `python3`, `py -3` or `uv run python` instead. To run less while
you work, add `-p "test_grid.py"` (one file) or `-k bounds` (a name filter) to the command.

You start with **56 tests, 32 failing** (`FAILED (failures=28, errors=4)`). The other 24 pass and must keep
passing.

## Your task

### Phase 1 — Triage and fix what QA reported (~15 min)

QA's tickets, as they were filed:

1. "Some levels crash with an `IndexError` as soon as the search reaches the last row or the last column."
2. "The hint route does not begin where the player is standing."
3. "The hint picture hides the start and the exit."

Contract to restore: `solve` returns a shortest route that starts at `S` and ends at `X`;
`render_with_path` writes `*` on the floor cells of the route and leaves every other glyph visible (`S` and `X`
now; arrows, keys and doors in the later phases).

* `solve(Maze.parse("####\n#SX#\n####"))` gives `[(1, 1), (1, 2)]`.
* For `"######\n#S..X#\n######"` the picture's middle row reads `#S**X#`.

Checked by `test_grid.py`, `test_solver.py` and `test_render.py`, which must go fully green; the feature tests
stay red until Phases 2 and 3. Checkpoint: **21 failing** after Phase 1.

### Phase 2 — One-way tiles (~15 min)

Design adds four tiles: `^` up, `v` down, `<` left, `>` right.

* A one-way tile can be **entered** from any of its four sides.
* From a one-way tile you can only **move in the direction of its arrow**. If that direction is a wall or the
  edge of the grid, the tile is a dead end.
* `Maze.parse` accepts the four glyphs; look-alikes such as `V`, `/` or `-` are still a `ValueError`.
* Routes treat the tiles like floor, but the picture keeps the arrow visible: `#S.>.X#` is drawn `#S*>*X#`.
* The tests call `maze.neighbors(pos)` (one argument) directly, so it must already apply the rule.

```text
######        #######        ######
#S>>v#        #S.<.X#        #S<.X#
####v#        #.###.#        ######
####X#        #.....#
######        #######
5 moves       8 moves        None
```

The arrows chain into a turn on the left. In the middle `<` can only be left towards the west, so the shortest
route goes round the bottom. On the right the tile points back at `S`, so there is no route.

Checked by `test_one_way.py`. Checkpoint: **13 failing** after Phase 2.

### Phase 3 — Keys and doors, at scale (~30 min)

Levels now contain keys `a`-`f` and doors `A`-`F`:

* Walking onto a key picks it up, and it works from the very next move.
* Door `A` can only be entered while you hold key `a` (`B` needs `b`, and so on); without it a door acts as a wall.
* Keys are never used up. A level may hold several keys, or doors, of the same letter. A key can lie in a
  dead end, or behind another door.
* The route picture keeps keys and doors visible. Glyphs such as `g`, `G`, `z` and `Z` stay invalid.

```text
#S.a.A.X#   6 moves        #S.aA.X#   5 moves        #S.A.X#   None        #S.a.B.X#   None
```

The suite measures **work, not seconds**. Every call to `Maze.neighbors` counts as one expansion, and each test
gives `Maze` an `expansion_budget`. Going over it raises `BudgetExceeded`, which the tests report as
`search used more than N expansions`. The budgets leave a correct solution at least 2x headroom. `test_scale.py`
has three 60x60 "gauntlet" levels (chambers joined by doors, keys scattered, a few decoy keys), a 300x300 open
field and a 99x99 winding corridor; routes must still be shortest. How you carry the key state is up to you, but
`neighbors(pos)` must stay callable with one argument and the expansion counting must stay as it is.

Checked by `test_keys_doors.py` and `test_scale.py`. Checkpoint: **0 failing**, and the whole suite runs in about
a second.

## Ground rules

* The AI assistant is allowed and expected. You own every line you keep and must be able to explain it.
* Run the tests after every change. The 24 passing tests are your regression net.
* Do not edit the existing files in `tests/`. Adding your own (for example `tests/test_extra.py`) is encouraged.
* Keep the public API: `Maze.parse`, `Maze.neighbors(pos)`, `solve`, `render_with_path`, `BudgetExceeded`.
* Fix causes, not symptoms: no special cases for particular mazes, no swallowing errors to hide a crash.
* Standard library only; the code must stay Python 3.9 compatible.

## What the interviewer is watching

* **Problem solving:** groups the 32 failures into families before touching code, tells "feature missing" from
  "behaviour broken", and expects some messages to change once an earlier problem is fixed.
* **Debugging discipline:** reproduce, hypothesise, confirm, then fix the cause. Catching an exception or
  special-casing a maze to turn a test green is the anti-pattern.
* **Design:** each rule lives in the layer that owns it (moves in `neighbors`, search in `solve`, drawing in
  `render`), and you can say what the search state is and why a cell alone is not enough.
* **Code quality:** small diffs, no copy-paste, honest names and docstrings, no weakened work counter.
* **Verification:** tests after every change, your own tests for the edge cases you find, failure messages read
  rather than skimmed, a timing check on the biggest test.
* **Communication:** states the plan before prompting, narrates hypotheses, gives complexity and budget margin.
* **AI collaboration:** scoped prompts with context, diffs reviewed rather than pasted. The in-round assistant may
  be weaker than the one you practice with.

## Stretch questions

1. There are 26 keys instead of 6. How big can the state space get, and what would you change?
2. Keys become single-use (opening door `A` consumes key `a`), or every key must be collected before leaving. What
   does the search state carry, what changes in the goal test, and what happens to the complexity?
3. Some floor tiles cost 3 (mud). Which algorithm replaces BFS, and what happens to your state?
4. A level is 10,000 x 10,000 and does not fit comfortably in memory. What would you try?

<details><summary>Hints (spoilers)</summary>

* Group the failures by message first. "unknown cell" is a missing feature, not a defect; messages that change
  after a fix were being hidden by it.
* For each defect, write a one-line repro in the REPL before you edit anything. Look at where a value is
  produced and where it is used: loop conditions, boundaries, what the picture writes over what.
* For Phase 3, ask whether "I am standing on cell p" fully describes where the search is. Two ways of reaching
  the same cell: can they have different futures?

</details>

> Stuck or done? The full approach is in [SOLUTION.md](SOLUTION.md).
