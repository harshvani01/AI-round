"""Shortest-route search over a parsed maze."""

from __future__ import annotations

from collections import deque
from typing import Dict, List, Optional, Tuple

from .grid import Maze, Pos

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
