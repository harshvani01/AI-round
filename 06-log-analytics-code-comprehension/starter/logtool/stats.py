"""Aggregate events into per-endpoint latency statistics."""

from __future__ import annotations

from typing import Dict, Iterable, List, Sequence

from .models import EndpointStats, LogEvent

SERVER_ERROR_MIN_STATUS = 500


def percentile(sorted_values: Sequence[float], p: float) -> float:
    """Return the nearest-rank ``p``-th percentile of an ascending sequence.

    ``p`` is in ``(0, 100]`` and may be fractional (``99.9``). The result is
    always one of the input values; nothing is interpolated.
    """
    if not sorted_values:
        raise ValueError("percentile of an empty sequence")
    if not 0 < p <= 100:
        raise ValueError(f"percentile must be in (0, 100], got {p}")
    index = int(p / 100 * len(sorted_values))
    return sorted_values[index]


def _stats_for(endpoint: str, events: List[LogEvent]) -> EndpointStats:
    latencies = [event.latency_ms for event in events]
    errors = sum(1 for event in events if event.status >= SERVER_ERROR_MIN_STATUS)
    return EndpointStats(
        endpoint=endpoint,
        count=len(events),
        errors=errors,
        mean_ms=sum(latencies) / len(latencies),
        p50_ms=percentile(sorted(latencies), 50),
        p95_ms=percentile(sorted(latencies), 95),
        p99_ms=percentile(sorted(latencies), 99),
        max_ms=max(latencies),
    )


def summarize(events: Iterable[LogEvent]) -> Dict[str, EndpointStats]:
    """Group events by endpoint and compute their statistics."""
    groups: Dict[str, List[LogEvent]] = {}
    for event in events:
        groups.setdefault(event.endpoint, []).append(event)
    return {name: _stats_for(name, group) for name, group in groups.items()}
