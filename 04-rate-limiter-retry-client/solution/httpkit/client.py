"""A small HTTP client that rate limits outgoing calls and retries transient failures."""
from __future__ import annotations

from typing import Any, Dict, Mapping, Optional, Protocol

from .clock import Clock
from .models import Limit, RateLimitExceeded, Response, TransportError
from .ratelimit import BucketRegistry, TokenBucket
from .retry import RetryPolicy, call_with_retry

__all__ = ["HttpClient", "Response", "Transport", "TransportError"]


class Transport(Protocol):
    """Whatever actually performs a call; raises ``TransportError`` if no response arrives."""

    def send(
        self,
        method: str,
        path: str,
        json: Any = None,
        headers: Optional[Dict[str, str]] = None,
    ) -> Response:
        """Perform one HTTP call."""


class HttpClient:
    """Calls a partner API politely: throttled per endpoint, retried on transient failures.

    ``limiter`` is an optional global bucket that every request must pass. ``limits`` maps
    ``"METHOD /route/{template}"`` to a ``Limit``; endpoints that are not listed use
    ``default_limit`` (each endpoint still gets its own bucket) and are not throttled if there
    is none. A request that would have to wait longer than ``max_wait`` seconds for a token
    raises ``RateLimitExceeded``; with ``max_wait=None`` it waits as long as it takes.
    """

    def __init__(
        self,
        transport: Transport,
        clock: Clock,
        limiter: Optional[TokenBucket] = None,
        policy: Optional[RetryPolicy] = None,
        *,
        limits: Optional[Mapping[str, Limit]] = None,
        default_limit: Optional[Limit] = None,
        max_wait: Optional[float] = None,
    ) -> None:
        self._transport = transport
        self._clock = clock
        self._limiter = limiter
        self._policy = policy if policy is not None else RetryPolicy()
        self._buckets = BucketRegistry(clock, limits=limits, default_limit=default_limit)
        self._max_wait = max_wait

    def request(
        self,
        method: str,
        route: str,
        *,
        json: Any = None,
        headers: Optional[Dict[str, str]] = None,
        **path_params: Any,
    ) -> Response:
        """Send a request; ``route`` is a path template such as ``/users/{id}``."""
        method = method.upper()
        path = route.format(**path_params)
        key = f"{method} {route}"

        def attempt() -> Response:
            self._throttle(key)
            return self._transport.send(method, path, json=json, headers=headers)

        return call_with_retry(attempt, self._policy, self._clock)

    def get(self, route: str, **kwargs: Any) -> Response:
        return self.request("GET", route, **kwargs)

    def post(self, route: str, **kwargs: Any) -> Response:
        return self.request("POST", route, **kwargs)

    def _throttle(self, key: str) -> None:
        waited = 0.0
        while True:
            wait = self._time_until_ready(key)
            if wait > 0.0:
                if self._max_wait is not None and waited + wait > self._max_wait:
                    raise RateLimitExceeded(wait)
                self._clock.sleep(wait)
                waited += wait
            elif self._take_tokens(key):
                return

    def _time_until_ready(self, key: str) -> float:
        wait = self._buckets.time_until_available(key)
        if self._limiter is not None:
            wait = max(wait, self._limiter.time_until_available())
        return wait

    def _take_tokens(self, key: str) -> bool:
        if self._limiter is not None and not self._limiter.try_acquire():
            return False
        return self._buckets.try_acquire(key)
