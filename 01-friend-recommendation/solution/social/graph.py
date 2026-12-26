"""In-memory social graph behind the "People You May Know" service.

The graph pretends to be a remote store: every call to :meth:`SocialGraph.friends_of`
is one round trip to it.  Tests can meter those round trips (see
:meth:`SocialGraph.start_metering`) to simulate the latency budget of a very large
production graph without depending on wall-clock time.  Block lists are small and
served from a local cache, so only friend lookups are counted.
"""
from __future__ import annotations

from typing import Dict, FrozenSet, List, Optional, Set


class UnknownUserError(KeyError):
    """Raised when an operation references a user that was never added."""


class RoundTripBudgetExceeded(RuntimeError):
    """Raised when more graph-store round trips are made than the budget allows."""


class SocialGraph:
    """Undirected friendships plus directed blocks, keyed by string user ids."""

    def __init__(self) -> None:
        self._friends: Dict[str, Set[str]] = {}
        self._blocked: Dict[str, Set[str]] = {}
        self.round_trips = 0
        self._budget: Optional[int] = None

    # -- construction ---------------------------------------------------------
    def add_user(self, user_id: str) -> None:
        self._friends.setdefault(user_id, set())
        self._blocked.setdefault(user_id, set())

    def add_friendship(self, a: str, b: str) -> None:
        """Make ``a`` and ``b`` friends."""
        self._require(a)
        self._require(b)
        if a == b:
            raise ValueError("a user cannot befriend themselves")
        self._friends[a].add(b)
        self._friends[b].add(a)

    def block(self, blocker: str, blocked: str) -> None:
        """Record that ``blocker`` has blocked ``blocked`` (one direction only)."""
        self._require(blocker)
        self._require(blocked)
        self._blocked[blocker].add(blocked)

    # -- queries ----------------------------------------------------------------
    def has_user(self, user_id: str) -> bool:
        return user_id in self._friends

    def users(self) -> List[str]:
        """All user ids, sorted."""
        return sorted(self._friends)

    def friends_of(self, user_id: str) -> FrozenSet[str]:
        """Snapshot of ``user_id``'s friends.  Costs one round trip."""
        self._require(user_id)
        self._charge()
        return frozenset(self._friends[user_id])

    def has_blocked(self, blocker: str, blocked: str) -> bool:
        """Whether ``blocker`` has blocked ``blocked`` (not the other way round)."""
        self._require(blocker)
        return blocked in self._blocked[blocker]

    # -- metering ---------------------------------------------------------------
    def start_metering(self, budget: Optional[int] = None) -> None:
        """Reset the round-trip counter; with ``budget`` set, exceeding it raises."""
        self.round_trips = 0
        self._budget = budget

    def _charge(self) -> None:
        self.round_trips += 1
        if self._budget is not None and self.round_trips > self._budget:
            raise RoundTripBudgetExceeded(
                f"used {self.round_trips} graph round trips, budget is {self._budget}"
            )

    def _require(self, user_id: str) -> None:
        if user_id not in self._friends:
            raise UnknownUserError(user_id)
