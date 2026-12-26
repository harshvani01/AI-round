"""In-memory event store with time-range queries."""

from __future__ import annotations

from bisect import bisect_left
from operator import attrgetter
from typing import Iterable, List, Optional, Tuple

from .models import LogEvent


class BudgetExceeded(RuntimeError):
    """Raised when a store has examined more events than its ``scan_budget``."""


class LogStore:
    """Holds events and answers time-range queries.

    Events are kept ordered by timestamp, so a query binary-searches the edges
    of its range and only touches the events inside it.

    ``scanned`` counts the events the store has had to examine while answering
    queries since construction (or the last :meth:`reset_counters`). When
    ``scan_budget`` is set, exceeding it raises :class:`BudgetExceeded`, which
    lets tests and callers cap how much work a report may cause.
    """

    def __init__(
        self, events: Iterable[LogEvent] = (), scan_budget: Optional[int] = None
    ) -> None:
        self._events: List[LogEvent] = []
        self._times: List[float] = []  # timestamps of _events, same order
        self._ordered = True  # False once an event arrives older than its predecessor
        self.scan_budget = scan_budget
        self.scanned = 0
        self.extend(events)

    def __len__(self) -> int:
        return len(self._events)

    def append(self, event: LogEvent) -> None:
        if self._times and event.ts < self._times[-1]:
            self._ordered = False
        self._events.append(event)
        self._times.append(event.ts)

    def extend(self, events: Iterable[LogEvent]) -> None:
        for event in events:
            self.append(event)

    def reset_counters(self) -> None:
        self.scanned = 0

    def _charge(self, amount: int) -> None:
        self.scanned += amount
        if self.scan_budget is not None and self.scanned > self.scan_budget:
            raise BudgetExceeded(
                f"scanned {self.scanned} events, budget is {self.scan_budget}"
            )

    def _ensure_ordered(self) -> None:
        if not self._ordered:
            self._events.sort(key=attrgetter("ts"))  # stable: ties keep arrival order
            self._times = [event.ts for event in self._events]
            self._ordered = True

    def span(self) -> Optional[Tuple[float, float]]:
        """Return ``(earliest_ts, latest_ts)``, or None when the store is empty."""
        if not self._events:
            return None
        self._ensure_ordered()
        return self._times[0], self._times[-1]

    def query(
        self, start: float, end: float, method: Optional[str] = None
    ) -> List[LogEvent]:
        """Return events with ``start <= ts < end``, ordered by timestamp.

        Events with equal timestamps keep the order they were added in. When
        ``method`` is given only events with that HTTP verb are returned.
        """
        self._ensure_ordered()
        low = bisect_left(self._times, start)
        high = bisect_left(self._times, end)
        if high <= low:
            return []
        self._charge(high - low)
        matches = self._events[low:high]
        if method:
            wanted = method.upper()
            matches = [event for event in matches if event.method == wanted]
        return matches
