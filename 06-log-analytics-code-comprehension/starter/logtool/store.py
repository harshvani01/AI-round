"""In-memory event store with time-range queries."""

from __future__ import annotations

from operator import attrgetter
from typing import Iterable, List, Optional, Tuple

from .models import LogEvent


class BudgetExceeded(RuntimeError):
    """Raised when a store has examined more events than its ``scan_budget``."""


class LogStore:
    """Holds events and answers time-range queries.

    ``scanned`` counts the events the store has had to examine while answering
    queries since construction (or the last :meth:`reset_counters`). When
    ``scan_budget`` is set, exceeding it raises :class:`BudgetExceeded`, which
    lets tests and callers cap how much work a report may cause.
    """

    def __init__(
        self, events: Iterable[LogEvent] = (), scan_budget: Optional[int] = None
    ) -> None:
        self._events: List[LogEvent] = list(events)
        self.scan_budget = scan_budget
        self.scanned = 0

    def __len__(self) -> int:
        return len(self._events)

    def append(self, event: LogEvent) -> None:
        self._events.append(event)

    def extend(self, events: Iterable[LogEvent]) -> None:
        self._events.extend(events)

    def reset_counters(self) -> None:
        self.scanned = 0

    def _charge(self, amount: int) -> None:
        self.scanned += amount
        if self.scan_budget is not None and self.scanned > self.scan_budget:
            raise BudgetExceeded(
                f"scanned {self.scanned} events, budget is {self.scan_budget}"
            )

    def span(self) -> Optional[Tuple[float, float]]:
        """Return ``(earliest_ts, latest_ts)``, or None when the store is empty."""
        if not self._events:
            return None
        self._charge(len(self._events))
        times = [event.ts for event in self._events]
        return min(times), max(times)

    def query(
        self, start: float, end: float, method: Optional[str] = None
    ) -> List[LogEvent]:
        """Return events with ``start <= ts < end``, ordered by timestamp.

        Events with equal timestamps keep the order they were added in. When
        ``method`` is given only events with that HTTP verb are returned.
        """
        self._charge(len(self._events))
        wanted = method.upper() if method else None
        matches = [
            event
            for event in self._events
            if start <= event.ts <= end and (wanted is None or event.method == wanted)
        ]
        matches.sort(key=attrgetter("ts"))
        return matches
