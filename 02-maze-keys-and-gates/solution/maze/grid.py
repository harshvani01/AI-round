"""Maze model: parsing, cell lookup and legal-move generation."""

from __future__ import annotations

from typing import List, Optional, Tuple

Pos = Tuple[int, int]

WALL = "#"
FLOOR = "."
START = "S"
EXIT = "X"
ARROWS = {"^": (-1, 0), "v": (1, 0), "<": (0, -1), ">": (0, 1)}
KEYS = "abcdef"
DOORS = KEYS.upper()
STEPS = ((-1, 0), (1, 0), (0, -1), (0, 1))
VALID_CELLS = frozenset(WALL + FLOOR + START + EXIT + KEYS + DOORS + "".join(ARROWS))


class BudgetExceeded(Exception):
    """Raised when a search calls ``Maze.neighbors`` more often than its budget allows."""


def _bit(letter: str) -> int:
    """Return the key-set bit of a key letter (``a``) or of the door it opens (``A``)."""
    return 1 << (ord(letter.lower()) - ord("a"))


class Maze:
    """A rectangular maze with one start and one exit.

    ``neighbors`` is the only way a solver reads moves, so counting its calls measures
    the search effort. When ``expansion_budget`` is set, the call that goes past it
    raises :class:`BudgetExceeded`.
    """

    def __init__(
        self,
        rows: List[str],
        start: Pos,
        exit_: Pos,
        expansion_budget: Optional[int] = None,
    ) -> None:
        self.rows = rows
        self.height = len(rows)
        self.width = len(rows[0])
        self.start = start
        self.exit = exit_
        self.expansion_budget = expansion_budget
        self.expansions = 0

    @classmethod
    def parse(cls, text: str, expansion_budget: Optional[int] = None) -> "Maze":
        """Build a maze from its ASCII picture; raise ValueError if it is malformed."""
        rows = text.splitlines()
        if not rows:
            raise ValueError("maze is empty")
        width = len(rows[0])
        start: Optional[Pos] = None
        exit_: Optional[Pos] = None
        for r, row in enumerate(rows):
            if len(row) != width:
                raise ValueError(f"row {r} has {len(row)} cells, expected {width}")
            for c, glyph in enumerate(row):
                if glyph not in VALID_CELLS:
                    raise ValueError(f"unknown cell {glyph!r} at row {r}, column {c}")
                if glyph == START:
                    if start is not None:
                        raise ValueError("maze has more than one start")
                    start = (r, c)
                elif glyph == EXIT:
                    if exit_ is not None:
                        raise ValueError("maze has more than one exit")
                    exit_ = (r, c)
        if start is None:
            raise ValueError("maze has no start")
        if exit_ is None:
            raise ValueError("maze has no exit")
        return cls(rows, start, exit_, expansion_budget)

    def cell(self, pos: Pos) -> str:
        """Return the glyph at ``pos``, which must lie inside the grid."""
        r, c = pos
        return self.rows[r][c]

    def in_bounds(self, pos: Pos) -> bool:
        """Return True when ``pos`` lies inside the grid."""
        r, c = pos
        return 0 <= r < self.height and 0 <= c < self.width

    def key_bit(self, pos: Pos) -> int:
        """Return the key-set bit of the key lying on ``pos``, or 0 when there is none."""
        glyph = self.cell(pos)
        return _bit(glyph) if glyph in KEYS else 0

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
