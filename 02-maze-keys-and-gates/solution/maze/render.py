"""Plain-text drawing of a maze with a route on top."""

from __future__ import annotations

from typing import Iterable

from .grid import FLOOR, Maze, Pos

ROUTE_MARK = "*"


def render_with_path(maze: Maze, path: Iterable[Pos]) -> str:
    """Draw the maze, marking the floor cells of ``path`` with ``*``.

    Every other glyph (start, exit, one-way tiles, keys, doors) stays visible.
    """
    grid = [list(row) for row in maze.rows]
    for r, c in path:
        if grid[r][c] == FLOOR:
            grid[r][c] = ROUTE_MARK
    return "\n".join("".join(row) for row in grid)
