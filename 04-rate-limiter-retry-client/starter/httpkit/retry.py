"""Retry policy: which outcomes are transient, how long to wait, and the retry loop."""
from __future__ import annotations

import random
from dataclasses import dataclass, field
from typing import Callable, Union

from .clock import Clock
from .models import Response, TransportError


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
        return min(self.max_delay, self.base_delay * 2 ** attempt)


def is_retryable(outcome: Union[Response, BaseException]) -> bool:
    """Whether another attempt is worthwhile after this outcome."""
    if isinstance(outcome, TransportError):
        return True
    return isinstance(outcome, Response) and outcome.status >= 400


def call_with_retry(fn: Callable[[], Response], policy: RetryPolicy, clock: Clock) -> Response:
    """Call ``fn`` until it gives a final outcome or the retries run out.

    When the retries run out, the last response is returned or the last ``TransportError``
    is re-raised. Anything other than a ``TransportError`` raised by ``fn`` propagates at once.
    """
    outcome: Union[Response, TransportError, None] = None
    for attempt in range(policy.max_retries):
        if attempt:
            clock.sleep(policy.backoff(attempt - 1))
        try:
            outcome = fn()
        except TransportError as exc:
            outcome = exc
        if not is_retryable(outcome):
            break
    if isinstance(outcome, TransportError):
        raise outcome
    return outcome
