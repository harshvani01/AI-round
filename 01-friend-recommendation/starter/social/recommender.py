"""Friend suggestions ("People You May Know")."""
from __future__ import annotations

from dataclasses import dataclass
from typing import List, Tuple

from .graph import SocialGraph


@dataclass(frozen=True)
class Suggestion:
    """One suggested user, with the evidence behind the suggestion."""

    user_id: str
    mutual_count: int
    mutual_friends: Tuple[str, ...]


def mutual_friend_count(graph: SocialGraph, a: str, b: str) -> int:
    """Number of friends that ``a`` and ``b`` have in common."""
    return len(graph.friends_of(a) | graph.friends_of(b))


def is_valid_suggestion(graph: SocialGraph, user_id: str, candidate_id: str) -> bool:
    """Whether ``candidate_id`` may be suggested to ``user_id`` at all."""
    if not graph.has_user(candidate_id):
        return False
    if candidate_id == user_id:
        return False
    if candidate_id in graph.friends_of(user_id):
        return False
    if graph.has_blocked(user_id, candidate_id):
        return False
    return True


def recommend(graph: SocialGraph, user_id: str, k: int = 5) -> List[Suggestion]:
    """Return up to ``k`` suggestions for ``user_id``, best first."""
    raise NotImplementedError("recommend() is not implemented yet")
