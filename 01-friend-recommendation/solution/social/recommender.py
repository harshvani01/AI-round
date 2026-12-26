"""Friend suggestions ("People You May Know")."""
from __future__ import annotations

import heapq
from collections import defaultdict
from dataclasses import dataclass
from typing import Dict, FrozenSet, List, Optional, Tuple

from .graph import SocialGraph


@dataclass(frozen=True)
class Suggestion:
    """One suggested user, with the evidence behind the suggestion."""

    user_id: str
    mutual_count: int
    mutual_friends: Tuple[str, ...]


def mutual_friend_count(graph: SocialGraph, a: str, b: str) -> int:
    """Number of friends that ``a`` and ``b`` have in common."""
    return len(graph.friends_of(a) & graph.friends_of(b))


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
