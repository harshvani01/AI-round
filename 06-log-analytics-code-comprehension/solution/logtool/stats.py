"""Aggregate events into per-endpoint latency statistics."""

from __future__ import annotations

from decimal import ROUND_CEILING, Decimal
from typing import Dict, Iterable, List, Sequence

from .models import EndpointStats, LogEvent

SERVER_ERROR_MIN_STATUS = 500


def _nearest_rank(p: float, n: int) -> int:
    """Return ``ceil(p / 100 * n)``, the 1-based nearest rank, without float error.

    ``99.9 / 100 * 1000`` is ``999.0000000000001`` in floating point, so rounding
    it up would pick rank 1000 instead of 999. ``Decimal(str(p))`` reads ``p``
    the way it was written, and the arithmetic below is exact.
    """
    exact = Decimal(str(p)) * n / 100
    return int(exact.to_integral_value(rounding=ROUND_CEILING))


def percentile(sorted_values: Sequence[float], p: float) -> float:
    """Return the nearest-rank ``p``-th percentile of an ascending sequence.

    ``p`` is in ``(0, 100]`` and may be fractional (``99.9``). The result is
    always one of the input values; nothing is interpolated.
    """
    if not sorted_values:
        raise ValueError("percentile of an empty sequence")
    if not 0 < p <= 100:
        raise ValueError(f"percentile must be in (0, 100], got {p}")
    return sorted_values[_nearest_rank(p, len(sorted_values)) - 1]


def _stats_for(endpoint: str, events: List[LogEvent]) -> EndpointStats:
    latencies = [event.latency_ms for event in events]
    ordered = sorted(latencies)
    errors = sum(1 for event in events if event.status >= SERVER_ERROR_MIN_STATUS)
    return EndpointStats(
        endpoint=endpoint,
        count=len(events),
        errors=errors,
        mean_ms=sum(latencies) / len(latencies),
        p50_ms=percentile(ordered, 50),
        p95_ms=percentile(ordered, 95),
        p99_ms=percentile(ordered, 99),
        max_ms=ordered[-1],
    )


def summarize(events: Iterable[LogEvent]) -> Dict[str, EndpointStats]:
    """Group events by endpoint and compute their statistics."""
    groups: Dict[str, List[LogEvent]] = {}
    for event in events:
        groups.setdefault(event.endpoint, []).append(event)
    return {name: _stats_for(name, group) for name, group in groups.items()}
