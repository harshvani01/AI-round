"""Plain-text drawing of a maze with a route on top."""

from __future__ import annotations

from typing import Iterable

from .grid import Maze, Pos

ROUTE_MARK = "*"


def render_with_path(maze: Maze, path: Iterable[Pos]) -> str:
    """Draw the maze, marking the cells of ``path`` with ``*``."""
    grid = [list(row) for row in maze.rows]
    for r, c in path:
        grid[r][c] = ROUTE_MARK
    return "\n".join("".join(row) for row in grid)
