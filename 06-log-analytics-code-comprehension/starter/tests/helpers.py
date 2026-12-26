"""Shared builders, oracles and seeded data generators for the logtool tests."""

from __future__ import annotations

import io
import math
import random
from contextlib import redirect_stderr, redirect_stdout
from fractions import Fraction
from typing import Callable, List, Optional, Tuple, TypeVar
from unittest import mock

from logtool.cli import main
from logtool.models import LogEvent
from logtool.store import BudgetExceeded

T0 = 1_773_446_400  # 2026-03-14T00:00:00Z
DAY = 86_400

T = TypeVar("T")

# method, path pattern, endpoint label, median latency (ms), server-error rate, weight
_TEMPLATES = [
    ("GET", "/orders", "GET /orders", 150, 0.005, 9),
    ("GET", "/orders/{a}", "GET /orders/:id", 80, 0.010, 20),
    ("GET", "/orders/{a}/items", "GET /orders/:id/items", 110, 0.010, 14),
    ("GET", "/orders/{a}/items/{b}", "GET /orders/:id/items/:id", 95, 0.012, 8),
    ("POST", "/orders", "POST /orders", 260, 0.030, 6),
    ("PUT", "/orders/{a}", "PUT /orders/:id", 180, 0.020, 3),
    ("DELETE", "/orders/{a}", "DELETE /orders/:id", 120, 0.020, 1),
    ("GET", "/v2/orders/{a}", "GET /v2/orders/:id", 85, 0.010, 5),
    ("GET", "/users/{a}", "GET /users/:id", 45, 0.004, 18),
    ("GET", "/users/{a}/orders", "GET /users/:id/orders", 130, 0.010, 7),
    ("POST", "/users", "POST /users", 220, 0.020, 2),
    ("POST", "/login", "POST /login", 310, 0.008, 5),
    ("POST", "/logout", "POST /logout", 25, 0.001, 2),
    ("GET", "/products", "GET /products", 70, 0.003, 16),
    ("GET", "/products/{a}", "GET /products/:id", 55, 0.003, 22),
    ("GET", "/products/{a}/reviews", "GET /products/:id/reviews", 140, 0.010, 8),
    ("GET", "/search", "GET /search", 210, 0.015, 12),
    ("GET", "/categories", "GET /categories", 30, 0.001, 6),
    ("GET", "/cart", "GET /cart", 40, 0.002, 10),
    ("POST", "/cart/items", "POST /cart/items", 90, 0.010, 6),
    ("DELETE", "/cart/items/{a}", "DELETE /cart/items/:id", 75, 0.010, 2),
    ("POST", "/checkout", "POST /checkout", 480, 0.040, 3),
    ("GET", "/health", "GET /health", 5, 0.000, 8),
    ("GET", "/teams/{u}/members", "GET /teams/:uuid/members", 100, 0.010, 4),
]
_SERVER_ERRORS = (500, 502, 503)


class CountingFloat(float):
    """A float that counts how often it is compared with ``<`` (as sorting does)."""

    comparisons = 0

    def __lt__(self, other: float) -> bool:
        CountingFloat.comparisons += 1
        return float.__lt__(self, other)


def make_event(
    ts: float,
    endpoint: Optional[str] = None,
    status: int = 200,
    latency_ms: float = 100.0,
    method: str = "GET",
    path: str = "/orders/1",
) -> LogEvent:
    return LogEvent(
        ts=ts,
        method=method,
        path=path,
        endpoint=endpoint if endpoint is not None else f"{method} {path}",
        status=status,
        latency_ms=latency_ms,
        size_bytes=512,
    )


def log_line(
    ts: str = "2026-03-14T09:26:53Z",
    method: str = "GET",
    target: str = "/orders/1234/items?x=1",
    status: int = 200,
    latency: str = "87ms",
    size: str = "512B",
) -> str:
    return f"{ts} {method} {target} {status} {latency} {size}"


def exact_rank(p: float, n: int) -> int:
    """1-based nearest rank, computed with exact rational arithmetic."""
    return math.ceil(Fraction(str(p)) * n / 100)


def attempt(work: Callable[[], T]) -> Tuple[Optional[T], Optional[str]]:
    """Run ``work``; return ``(result, None)``, or ``(None, message)`` if a store budget ran out.

    Tests call ``self.fail`` after this returns, outside any ``except`` block,
    so the failure report is one line instead of a chained traceback.
    """
    try:
        return work(), None
    except BudgetExceeded as exc:
        return None, str(exc)


def run_cli(args: List[str], stdin_text: str = "") -> Tuple[int, str, str]:
    """Call ``logtool.cli.main`` and return ``(exit_code, stdout, stderr)``."""
    out, err = io.StringIO(), io.StringIO()
    with mock.patch("sys.stdin", io.StringIO(stdin_text)):
        with redirect_stdout(out), redirect_stderr(err):
            code = main(args)
    return code, out.getvalue(), err.getvalue()


def _uuid_text(rng: random.Random) -> str:
    digits = "%032x" % rng.getrandbits(128)
    return f"{digits[:8]}-{digits[8:12]}-{digits[12:16]}-{digits[16:20]}-{digits[20:]}"


def generate_events(
    count: int,
    seed: int,
    start: int = T0,
    span: int = DAY,
    latency_type: Callable[[float], float] = float,
) -> List[LogEvent]:
    """Build ``count`` plausible events in ``[start, start + span)``, reproducibly.

    Timestamps are whole seconds, mostly increasing but shuffled inside blocks
    of 100 the way concurrent writers interleave log lines. Latencies are whole
    milliseconds. Endpoint labels come straight from the templates above, so
    these events do not depend on ``normalize_path``.
    """
    rng = random.Random(seed)
    picks = rng.choices(range(len(_TEMPLATES)), weights=[t[5] for t in _TEMPLATES], k=count)
    stamps = sorted(rng.randrange(span) for _ in range(count))
    for first in range(0, count, 100):
        block = stamps[first : first + 100]
        rng.shuffle(block)
        stamps[first : first + 100] = block
    team_ids = [_uuid_text(rng) for _ in range(64)]
    events = []
    for stamp, pick in zip(stamps, picks):
        method, pattern, endpoint, median, error_rate, _ = _TEMPLATES[pick]
        path = pattern.format(
            a=rng.randrange(1, 100_000), b=rng.randrange(1, 50), u=team_ids[stamp % 64]
        )
        roll = rng.random()
        if roll < error_rate:
            status = _SERVER_ERRORS[stamp % 3]
        elif roll < error_rate + 0.02:
            status = 404
        else:
            status = 200
        latency = max(1, round(median * rng.lognormvariate(0.0, 0.55)))
        events.append(
            LogEvent(
                ts=start + stamp,
                method=method,
                path=path,
                endpoint=endpoint,
                status=status,
                latency_ms=latency_type(latency),
                size_bytes=rng.randrange(200, 20_000),
            )
        )
    return events
