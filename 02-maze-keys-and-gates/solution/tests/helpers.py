"""Maze builders, a seeded generator and route checks shared by the test files."""

from __future__ import annotations

import os
import traceback
from typing import List, Optional, Sequence, Set, Tuple

from maze import BudgetExceeded, Maze, solve

# unittest convention: frames of this module are left out of assertion tracebacks
__unittest = True

Pos = Tuple[int, int]

SMALL_BUDGET = 20_000
ARROW_STEPS = {"^": (-1, 0), "v": (1, 0), "<": (0, -1), ">": (0, 1)}
KEY_LETTERS = "abcdef"
DOOR_LETTERS = "ABCDEF"


def _prefix(label: str) -> str:
    return f"{label}: " if label else ""


def crash_note(err: BaseException) -> str:
    """One line about an unexpected exception: its type, message and the frame that raised it."""
    frame = traceback.extract_tb(err.__traceback__)[-1]
    where = f"{os.path.basename(frame.filename)}:{frame.lineno} in {frame.name}"
    return f"{type(err).__name__}: {err} ({where})"


def text_of(rows: Sequence[str]) -> str:
    """Join picture rows into the text that ``Maze.parse`` expects."""
    return "\n".join(rows)


def parse_fails(text: str) -> bool:
    """True when ``Maze.parse`` rejects ``text`` with a ValueError."""
    try:
        Maze.parse(text)
    except ValueError:
        return True
    return False


class Rng:
    """Tiny seeded generator (xorshift32): the same numbers on every Python version."""

    def __init__(self, seed: int) -> None:
        self.state = ((seed + 1) * 2654435761) & 0xFFFFFFFF
        for _ in range(4):
            self.next()

    def next(self) -> int:
        x = self.state
        x ^= (x << 13) & 0xFFFFFFFF
        x ^= x >> 17
        x ^= (x << 5) & 0xFFFFFFFF
        self.state = x
        return x

    def below(self, n: int) -> int:
        """A number in ``range(n)``."""
        return (self.next() >> 8) % n

    def percent(self, p: int) -> bool:
        """True in about ``p`` percent of the calls."""
        return self.below(100) < p


def _shuffled(rng: Rng, items: List[Pos]) -> List[Pos]:
    for i in range(len(items) - 1, 0, -1):
        j = rng.below(i + 1)
        items[i], items[j] = items[j], items[i]
    return items


def open_grid(height: int, width: int) -> str:
    """An empty field without any walls: start top-left, exit bottom-right."""
    rows = ["." * width for _ in range(height)]
    rows[0] = "S" + rows[0][1:]
    rows[-1] = rows[-1][:-1] + "X"
    return text_of(rows)


def serpentine(height: int, width: int) -> str:
    """One long winding corridor from the top-left corner; ``height`` must be odd."""
    rows = []
    for r in range(height):
        if r % 2 == 0:
            rows.append("." * width)
        elif (r // 2) % 2 == 0:
            rows.append("#" * (width - 1) + ".")
        else:
            rows.append("." + "#" * (width - 1))
    rows[0] = "S" + rows[0][1:]
    if (height // 2) % 2 == 0:
        rows[-1] = rows[-1][:-1] + "X"
    else:
        rows[-1] = "X" + rows[-1][1:]
    return text_of(rows)


def random_open_maze(seed: int) -> str:
    """A small maze of walls and floor only. The border is not walled, so routes can hug it."""
    rng = Rng(seed)
    height, width = 5 + rng.below(4), 6 + rng.below(5)
    grid = [["#" if rng.percent(30) else "." for _ in range(width)] for _ in range(height)]
    cells = _shuffled(rng, [(r, c) for r in range(height) for c in range(width)])
    (sr, sc), (xr, xc) = cells[0], cells[1]
    grid[sr][sc], grid[xr][xc] = "S", "X"
    return text_of(["".join(row) for row in grid])


def random_small_maze(seed: int) -> str:
    """A small maze mixing walls, one-way tiles, keys and doors."""
    rng = Rng(seed)
    height, width = 5 + rng.below(3), 7 + rng.below(3)
    grid = []
    for _ in range(height):
        row = []
        for _ in range(width):
            roll = rng.below(100)
            if roll < 22:
                row.append("#")
            elif roll < 34:
                row.append("^v<>"[rng.below(4)])
            else:
                row.append(".")
        grid.append(row)
    cells = _shuffled(rng, [(r, c) for r in range(height) for c in range(width)])
    glyphs = ["S", "X"]
    for letter in KEY_LETTERS[: 1 + rng.below(3)]:
        glyphs.extend(letter for _ in range(1 + rng.below(2)))
        glyphs.extend(letter.upper() for _ in range(1 + rng.below(2)))
    for (r, c), glyph in zip(cells, glyphs):
        grid[r][c] = glyph
    return text_of(["".join(row) for row in grid])


GAUNTLET_SIZE = 60
CHAMBER_HEIGHTS = (8, 7, 7, 8, 7, 7, 8)


def _carve(grid: List[List[str]], src: Pos, dst: Pos) -> None:
    """Open a corridor from ``src`` to ``dst``: first along the rows, then along the columns."""
    r, c = src
    while r != dst[0]:
        r += 1 if dst[0] > r else -1
        if grid[r][c] == "#":
            grid[r][c] = "."
    while c != dst[1]:
        c += 1 if dst[1] > c else -1
        if grid[r][c] == "#":
            grid[r][c] = "."


def _reachable(grid: List[List[str]], top: int, bottom: int, src: Pos) -> Set[Pos]:
    """Cells of the chamber spanning rows ``top``..``bottom`` that can be walked to from ``src``."""
    seen = {src}
    todo = [src]
    while todo:
        r, c = todo.pop()
        for nr, nc in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
            if top <= nr <= bottom and 1 <= nc <= GAUNTLET_SIZE - 2:
                if grid[nr][nc] != "#" and (nr, nc) not in seen:
                    seen.add((nr, nc))
                    todo.append((nr, nc))
    return seen


def gauntlet(seed: int) -> str:
    """A 60x60 maze: seven rubble-filled chambers in a snake, joined by doors A to F.

    The key to door k lies somewhere in chamber k, so the doors have to be opened in order.
    Three decoy keys with random letters lie around too; they multiply the different key
    sets a search can be holding when it walks through a chamber.
    """
    rng = Rng(seed)
    size = GAUNTLET_SIZE
    left, right = 1, size - 2
    grid = [["#"] * size for _ in range(size)]
    chambers = []
    top = 1
    for height in CHAMBER_HEIGHTS:
        chambers.append((top, top + height - 1))
        top += height + 1
    for top, bottom in chambers:
        for r in range(top, bottom + 1):
            for c in range(left, right + 1):
                grid[r][c] = "#" if rng.percent(16) else "."
    entries = []
    for k, (top, bottom) in enumerate(chambers):
        eastbound = k % 2 == 0
        entry = (top, left if eastbound else right)
        leave = (bottom, right if eastbound else left)
        entries.append(entry)
        for r, c in (entry, leave):
            grid[r][c] = "."
        if k < len(DOOR_LETTERS):
            grid[bottom + 1][leave[1]] = DOOR_LETTERS[k]
    grid[1][1] = "S"
    grid[chambers[-1][1]][right] = "X"
    drops = [(k, KEY_LETTERS[k]) for k in range(len(KEY_LETTERS))]
    drops += [(rng.below(6), KEY_LETTERS[rng.below(6)]) for _ in range(3)]
    for k, letter in drops:
        top, bottom = chambers[k]
        while True:
            r, c = top + rng.below(bottom - top + 1), left + rng.below(right - left + 1)
            if grid[r][c] in ".#":
                break
        grid[r][c] = letter
    for (top, bottom), entry in zip(chambers, entries):
        reach = _reachable(grid, top, bottom, entry)
        for r in range(top, bottom + 1):
            for c in range(left, right + 1):
                if grid[r][c] != "#" and (r, c) not in reach:
                    _carve(grid, entry, (r, c))
                    reach = _reachable(grid, top, bottom, entry)
    return text_of(["".join(row) for row in grid])


def find_glyph(text: str, glyph: str) -> Pos:
    for r, row in enumerate(text.split("\n")):
        c = row.find(glyph)
        if c >= 0:
            return (r, c)
    raise ValueError(f"no {glyph!r} in the maze")


def open_cells(text: str) -> int:
    """Number of cells that are not walls."""
    return sum(1 for glyph in text if glyph not in "#\n")


def bordered(text: str) -> str:
    """Wrap a maze in a ring of walls, so that no search ever reaches the edge of the grid."""
    rows = text.split("\n")
    wall = "#" * (len(rows[0]) + 2)
    return text_of([wall] + ["#" + row + "#" for row in rows] + [wall])


def plain_reachable(text: str) -> bool:
    """Flood fill: can X be reached from S in a maze made of walls and floor only?"""
    rows = text.split("\n")
    start, exit_ = find_glyph(text, "S"), find_glyph(text, "X")
    seen = {start}
    todo = [start]
    while todo:
        r, c = todo.pop()
        for nr, nc in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
            if 0 <= nr < len(rows) and 0 <= nc < len(rows[0]):
                if rows[nr][nc] != "#" and (nr, nc) not in seen:
                    seen.add((nr, nc))
                    todo.append((nr, nc))
    return exit_ in seen


def solve_maze(case, text: str, budget: int = SMALL_BUDGET,
               label: str = "") -> Tuple[Maze, Optional[List[Pos]]]:
    """Parse and solve ``text``; a rejected picture or a runaway search becomes a short failure."""
    maze = None
    problem = ""
    try:
        maze = Maze.parse(text, expansion_budget=budget)
    except ValueError as err:
        problem = f"Maze.parse rejected the maze: {err}"
    if maze is None:
        case.fail(_prefix(label) + problem)
    route = None
    try:
        route = solve(maze)
    except BudgetExceeded:
        problem = f"search used more than {budget} expansions"
    except RecursionError:
        problem = "solve ran into the recursion limit"
    except Exception as err:
        problem = f"solve raised {crash_note(err)}"
    if problem:
        case.fail(_prefix(label) + problem)
    return maze, route


def solve_text(case, text: str, budget: int = SMALL_BUDGET,
               label: str = "") -> Optional[List[Pos]]:
    """Like ``solve_maze``, but return only the route."""
    return solve_maze(case, text, budget, label)[1]


def neighbors_of(case, maze: Maze, pos: Pos, label: str = "") -> List[Pos]:
    """``maze.neighbors(pos)``, with a crash reported as a short failure."""
    found = None
    problem = ""
    try:
        found = maze.neighbors(pos)
    except Exception as err:
        problem = f"neighbors{pos} raised {crash_note(err)}"
    if problem:
        case.fail(_prefix(label) + problem)
    return found


def check_steps(case, text: str, route: Sequence[Pos], label: str = "") -> None:
    """Check every step of ``route`` against the movement rules, ignoring where it starts or ends.

    Steps are single moves over open cells; a one-way tile is left only along its arrow; a
    door is entered only while its key is held (keys are picked up on entering their cell).
    """
    rows = text.split("\n")
    height, width = len(rows), len(rows[0])
    prefix = _prefix(label)
    held = set()
    for i in range(1, len(route)):
        prev, cur = route[i - 1], route[i]
        dr, dc = cur[0] - prev[0], cur[1] - prev[1]
        case.assertEqual(abs(dr) + abs(dc), 1, f"{prefix}step {i}: {prev} -> {cur} is not one move")
        case.assertTrue(0 <= cur[0] < height and 0 <= cur[1] < width,
                        f"{prefix}step {i}: {cur} is outside the grid")
        glyph = rows[cur[0]][cur[1]]
        case.assertNotEqual(glyph, "#", f"{prefix}step {i}: walked into a wall at {cur}")
        before = rows[prev[0]][prev[1]]
        if before in ARROW_STEPS:
            case.assertTrue((dr, dc) == ARROW_STEPS[before],
                            f"{prefix}step {i}: left the {before!r} tile at {prev} the wrong way")
        if glyph in DOOR_LETTERS:
            case.assertIn(glyph.lower(), held,
                          f"{prefix}step {i}: entered door {glyph} without its key")
        if glyph in KEY_LETTERS:
            held.add(glyph)


def check_route(case, text: str, route: Optional[Sequence[Pos]], moves: Optional[int] = None,
                label: str = "") -> None:
    """Check that ``route`` is a legal walk from S to X, with exactly ``moves`` moves if given."""
    prefix = _prefix(label)
    case.assertIsNotNone(route, f"{prefix}expected a route, got None")
    case.assertTrue(len(route) > 0, f"{prefix}the route is empty")
    start, exit_ = find_glyph(text, "S"), find_glyph(text, "X")
    case.assertTrue(route[0] == start, f"{prefix}route starts at {route[0]}, not at S {start}")
    case.assertTrue(route[-1] == exit_, f"{prefix}route ends at {route[-1]}, not at X {exit_}")
    check_steps(case, text, route, label)
    if moves is not None:
        case.assertTrue(len(route) - 1 == moves,
                        f"{prefix}expected a route of {moves} moves, got {len(route) - 1}")


def check_solves(case, text: str, moves: Optional[int], budget: int = SMALL_BUDGET,
                 label: str = "") -> Optional[List[Pos]]:
    """Solve ``text``; expect no route when ``moves`` is None, else a legal route of that length."""
    route = solve_text(case, text, budget, label)
    if moves is None:
        found = "" if route is None else f" of {len(route) - 1} moves"
        case.assertTrue(route is None,
                        f"{_prefix(label)}the exit is unreachable, got a route{found}")
    else:
        check_route(case, text, route, moves, label)
    return route


def assert_same_route(case, got: Optional[Sequence[Pos]], want: Sequence[Pos],
                      label: str = "") -> None:
    """Compare two routes cell by cell, stopping at the first difference."""
    prefix = _prefix(label)
    case.assertIsNotNone(got, f"{prefix}expected a route, got None")
    case.assertEqual(len(got), len(want), f"{prefix}route has the wrong number of cells")
    for i, (g, w) in enumerate(zip(got, want)):
        case.assertTrue(g == w, f"{prefix}route differs at position={i}: got {g}, expected {w}")


def assert_same_cells(case, got: Sequence[Pos], want: Sequence[Pos], label: str = "") -> None:
    """Compare two short collections of cells, ignoring order."""
    case.assertTrue(sorted(got) == sorted(want),
                    f"{_prefix(label)}got {sorted(got)}, expected {sorted(want)}")


def assert_same_picture(case, got: str, want: str, label: str = "") -> None:
    """Compare two pictures row by row, stopping at the first difference."""
    prefix = _prefix(label)
    got_rows, want_rows = got.split("\n"), want.split("\n")
    case.assertEqual(len(got_rows), len(want_rows), f"{prefix}wrong number of rows")
    for i, (g, w) in enumerate(zip(got_rows, want_rows)):
        case.assertTrue(g == w, f"{prefix}row {i}: got {g!r}, expected {w!r}")
