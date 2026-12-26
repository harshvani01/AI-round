"""Retry policy: which outcomes are transient, how long to wait, and the retry loop."""
from __future__ import annotations

import math
import random
from dataclasses import dataclass, field
from typing import Callable, Optional, Union

from .clock import Clock
from .models import Response, TransportError

RETRYABLE_STATUSES = frozenset({429, 500, 502, 503, 504})
RETRY_AFTER_STATUSES = frozenset({429, 503})


@dataclass
class RetryPolicy:
    """How often and how patiently to retry.

    ``max_retries`` counts retries, so one call is attempted at most ``max_retries + 1`` times.
    Delays grow as ``base_delay * 2**attempt`` up to ``max_delay``; with ``jitter`` the delay
    actually slept is drawn uniformly from ``[0, that value]`` using ``rng``.
    """

    max_retries: int = 3
    base_delay: float = 0.5
    max_delay: float = 30.0
    jitter: bool = False
    rng: random.Random = field(default_factory=random.Random)

    def backoff(self, attempt: int) -> float:
        """Delay before retry number ``attempt`` (the first retry is attempt 0)."""
        ceiling = min(self.max_delay, self.base_delay * 2 ** attempt)
        return self.rng.uniform(0.0, ceiling) if self.jitter else ceiling


def is_retryable(outcome: Union[Response, BaseException]) -> bool:
    """Transport failures and the statuses 429, 500, 502, 503 and 504 are transient."""
    if isinstance(outcome, TransportError):
        return True
    return isinstance(outcome, Response) and outcome.status in RETRYABLE_STATUSES


def retry_after_seconds(response: Response) -> Optional[float]:
    """Delay requested by a ``Retry-After`` header in seconds; None if absent or unusable."""
    raw = response.header("Retry-After")
    if raw is None:
        return None
    try:
        seconds = float(raw)
    except ValueError:
        return None
    return seconds if math.isfinite(seconds) and seconds >= 0 else None


def call_with_retry(fn: Callable[[], Response], policy: RetryPolicy, clock: Clock) -> Response:
    """Call ``fn`` until it gives a final outcome or the retries run out.

    When the retries run out, the last response is returned or the last ``TransportError``
    is re-raised. Anything other than a ``TransportError`` raised by ``fn`` propagates at once.
    """
    outcome: Union[Response, TransportError, None] = None
    for attempt in range(policy.max_retries + 1):
        if attempt:
            clock.sleep(_delay_before_retry(policy, attempt - 1, outcome))
        try:
            outcome = fn()
        except TransportError as exc:
            outcome = exc
        if not is_retryable(outcome):
            break
    if isinstance(outcome, TransportError):
        raise outcome
    return outcome


def _delay_before_retry(policy: RetryPolicy, attempt: int, outcome: object) -> float:
    if isinstance(outcome, Response) and outcome.status in RETRY_AFTER_STATUSES:
        requested = retry_after_seconds(outcome)
        if requested is not None:
            return min(requested, policy.max_delay)
    return policy.backoff(attempt)
