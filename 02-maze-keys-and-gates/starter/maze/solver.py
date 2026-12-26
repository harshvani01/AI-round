"""Shortest-route search over a parsed maze."""

from __future__ import annotations

from collections import deque
from typing import Dict, List, Optional

from .grid import Maze, Pos


def solve(maze: Maze) -> Optional[List[Pos]]:
    """Return a shortest route from the start to the exit, or None if there is none.

    The route lists every cell walked, start and exit included.
    """
    parent: Dict[Pos, Optional[Pos]] = {maze.start: None}
    queue = deque([maze.start])
    while queue:
        pos = queue.popleft()
        if pos == maze.exit:
            return _trace_back(parent, maze.start, pos)
        for nxt in maze.neighbors(pos):
            if nxt not in parent:
                parent[nxt] = pos
                queue.append(nxt)
    return None


def _trace_back(parent: Dict[Pos, Optional[Pos]], start: Pos, goal: Pos) -> List[Pos]:
    route: List[Pos] = []
    cursor = goal
    while cursor != start:
        route.append(cursor)
        cursor = parent[cursor]
    route.reverse()
    return route
