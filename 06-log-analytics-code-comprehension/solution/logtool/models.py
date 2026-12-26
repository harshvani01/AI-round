"""Plain data containers shared by the rest of logtool."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Tuple


@dataclass(frozen=True)
class LogEvent:
    """One parsed access-log line."""

    ts: float  # epoch seconds, UTC
    method: str  # upper-case HTTP verb
    path: str  # request target as logged, query string included
    endpoint: str  # grouping label, e.g. "GET /orders/:id/items"
    status: int
    latency_ms: float
    size_bytes: int


@dataclass(frozen=True)
class EndpointStats:
    """Latency and error figures for one endpoint over some set of events."""

    endpoint: str
    count: int
    errors: int
    mean_ms: float
    p50_ms: float
    p95_ms: float
    p99_ms: float
    max_ms: float

    @property
    def error_rate(self) -> float:
        """Fraction of requests that were server errors; 0.0 when there are none."""
        return self.errors / self.count if self.count else 0.0


@dataclass(frozen=True)
class WindowSummary:
    """Everything observed in one time window ``[start, end)``."""

    start: float
    end: float
    count: int
    errors: int
    endpoints: Dict[str, EndpointStats]


@dataclass
class ParseResult:
    """Outcome of parsing a whole file: the events plus what was skipped."""

    events: List[LogEvent] = field(default_factory=list)
    skipped: int = 0
    samples: List[Tuple[int, str]] = field(default_factory=list)
