"""Token-bucket rate limiting driven by an injected clock."""
from __future__ import annotations

from typing import Dict, Mapping, Optional

from .clock import Clock
from .models import Limit


class TokenBucket:
    """Holds up to ``capacity`` tokens and earns ``refill_per_sec`` more every second."""

    def __init__(self, capacity: float, refill_per_sec: float, clock: Clock) -> None:
        if not capacity > 0 or not refill_per_sec > 0:
            raise ValueError("capacity and refill_per_sec must be positive")
        self.capacity = float(capacity)
        self.refill_per_sec = float(refill_per_sec)
        self._clock = clock
        self._tokens = self.capacity
        self._last_refill = clock.now()

    def try_acquire(self, n: int = 1) -> bool:
        """Take ``n`` tokens if all of them are available right now, otherwise take none."""
        self._refill()
        if self._tokens >= n:
            self._tokens -= n
            return True
        return False

    def time_until_available(self, n: int = 1) -> float:
        """Seconds until ``n`` tokens can be taken (0.0 if they can be taken now)."""
        self._refill()
        return max(0.0, (n - self._tokens) / self.refill_per_sec)

    def _refill(self) -> None:
        now = self._clock.now()
        earned = int((now - self._last_refill) * self.refill_per_sec)
        self._tokens = min(self.capacity, self._tokens + earned)
        self._last_refill = now


class BucketRegistry:
    """One lazily created ``TokenBucket`` per key, e.g. ``"user:42"`` or ``"GET /search"``.

    ``limits`` maps keys to their ``Limit``; other keys use ``default_limit`` and are not
    throttled at all if there is none.
    """

    def __init__(
        self,
        clock: Clock,
        limits: Optional[Mapping[str, Limit]] = None,
        default_limit: Optional[Limit] = None,
        idle_ttl: float = 300.0,
    ) -> None:
        self._clock = clock
        self._limits = dict(limits or {})
        self._default_limit = default_limit
        self._idle_ttl = idle_ttl
        self._buckets: Dict[str, TokenBucket] = {}

    def __len__(self) -> int:
        return len(self._buckets)

    def try_acquire(self, key: str, n: int = 1) -> bool:
        """Take ``n`` tokens from the bucket of ``key``; always succeeds for unlimited keys."""
        bucket = self._bucket(key)
        return True if bucket is None else bucket.try_acquire(n)

    def time_until_available(self, key: str, n: int = 1) -> float:
        """Seconds until the bucket of ``key`` can hand out ``n`` tokens."""
        bucket = self._bucket(key)
        return 0.0 if bucket is None else bucket.time_until_available(n)

    def _bucket(self, key: str) -> Optional[TokenBucket]:
        bucket = self._buckets.get(key)
        if bucket is None:
            limit = self._limits.get(key, self._default_limit)
            if limit is None:
                return None
            bucket = TokenBucket(limit.capacity, limit.refill_per_sec, self._clock)
            self._buckets[key] = bucket
        return bucket
