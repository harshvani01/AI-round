"""A small HTTP client that rate limits outgoing calls and retries transient failures."""
from __future__ import annotations

from typing import Any, Dict, Optional, Protocol

from .clock import Clock
from .models import Response, TransportError
from .ratelimit import TokenBucket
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
    """Calls a partner API politely: throttled by an optional global limiter, retried on failure."""

    def __init__(
        self,
        transport: Transport,
        clock: Clock,
        limiter: Optional[TokenBucket] = None,
        policy: Optional[RetryPolicy] = None,
    ) -> None:
        self._transport = transport
        self._clock = clock
        self._limiter = limiter
        self._policy = policy if policy is not None else RetryPolicy()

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

        def attempt() -> Response:
            self._wait_for_token()
            return self._transport.send(method, path, json=json, headers=headers)

        return call_with_retry(attempt, self._policy, self._clock)

    def get(self, route: str, **kwargs: Any) -> Response:
        return self.request("GET", route, **kwargs)

    def post(self, route: str, **kwargs: Any) -> Response:
        return self.request("POST", route, **kwargs)

    def _wait_for_token(self) -> None:
        if self._limiter is None:
            return
        while not self._limiter.try_acquire():
            self._clock.sleep(self._limiter.time_until_available())
