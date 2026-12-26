"""Split a time range into fixed-width windows and summarise each one."""

from __future__ import annotations

import math
from typing import Iterator

from .models import WindowSummary
from .stats import summarize
from .store import LogStore


def iter_windows(
    store: LogStore, start: float, end: float, width_seconds: float
) -> Iterator[WindowSummary]:
    """Yield one :class:`WindowSummary` per ``width_seconds`` slice of ``[start, end)``.

    Windows are anchored at ``start``. The last one is cut at ``end`` when the
    range is not a whole number of widths. Windows without any events are
    still yielded, so the output has one entry per slice.
    """
    if width_seconds <= 0:
        raise ValueError("width_seconds must be positive")
    if end <= start:
        raise ValueError("end must be after start")
    for index in range(math.ceil((end - start) / width_seconds)):
        window_start = start + index * width_seconds
        window_end = min(window_start + width_seconds, end)
        events = store.query(window_start, window_end)
        endpoints = summarize(events)
        yield WindowSummary(
            start=window_start,
            end=window_end,
            count=len(events),
            errors=sum(stats.errors for stats in endpoints.values()),
            endpoints=endpoints,
        )
