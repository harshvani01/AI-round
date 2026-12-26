"""Rank endpoints and render plain-text tables."""

from __future__ import annotations

from typing import Iterable, List, Sequence

from .models import EndpointStats, WindowSummary
from .stats import summarize
from .store import LogStore
from .timeutil import format_iso

EMPTY_TABLE = "(no requests in range)"

_ENDPOINT_HEADER = ("ENDPOINT", "COUNT", "ERR%", "P50", "P95", "P99", "MAX")
_WINDOW_HEADER = ("WINDOW START", "REQUESTS", "ERRORS", "ERR%")


def top_slowest(
    store: LogStore, start: float, end: float, n: int = 10, min_count: int = 1
) -> List[EndpointStats]:
    """Return the ``n`` endpoints with the highest p95 latency in ``[start, end)``.

    Endpoints with fewer than ``min_count`` requests are left out, because a
    percentile over a handful of samples is mostly noise. Ties on p95 are
    broken by endpoint name so the ranking is stable.
    """
    if n < 0:
        raise ValueError("n must not be negative")
    stats = summarize(store.query(start, end)).values()
    rows = [row for row in stats if row.count >= min_count]
    rows.sort(key=lambda row: (-row.p95_ms, row.endpoint))
    return rows[:n]


def _format(table: List[Sequence[str]]) -> str:
    """Left-align the first column, right-align the rest, separate with two spaces."""
    widths = [max(len(row[col]) for row in table) for col in range(len(table[0]))]
    lines = []
    for row in table:
        cells = [row[0].ljust(widths[0])]
        cells.extend(cell.rjust(width) for cell, width in zip(row[1:], widths[1:]))
        lines.append("  ".join(cells).rstrip())
    return "\n".join(lines)


def render_table(rows: Sequence[EndpointStats]) -> str:
    """Render endpoint rows (as returned by :func:`top_slowest`) as text."""
    if not rows:
        return EMPTY_TABLE
    table: List[Sequence[str]] = [_ENDPOINT_HEADER]
    for row in rows:
        table.append(
            (
                row.endpoint,
                str(row.count),
                f"{row.error_rate * 100:.1f}",
                f"{row.p50_ms:.1f}",
                f"{row.p95_ms:.1f}",
                f"{row.p99_ms:.1f}",
                f"{row.max_ms:.1f}",
            )
        )
    return _format(table)


def render_window_table(summaries: Iterable[WindowSummary]) -> str:
    """Render one line per window: start time, request count and error figures."""
    table: List[Sequence[str]] = [_WINDOW_HEADER]
    for summary in summaries:
        rate = summary.errors / summary.count * 100 if summary.count else 0.0
        table.append(
            (
                format_iso(summary.start),
                str(summary.count),
                str(summary.errors),
                f"{rate:.1f}",
            )
        )
    if len(table) == 1:
        return EMPTY_TABLE
    return _format(table)
