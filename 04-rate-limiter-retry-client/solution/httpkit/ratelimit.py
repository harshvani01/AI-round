"""Token-bucket rate limiting driven by an injected clock."""
from __future__ import annotations

import threading
from typing import Dict, Mapping, Optional

from .clock import Clock
from .models import Limit

# A request that is less than a microsecond early counts as on time. Without this slack,
# sleeping exactly ``time_until_available()`` can leave the bucket a rounding error short.
_SLACK_SECONDS = 1e-6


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
        self._lock = threading.Lock()

    def try_acquire(self, n: int = 1) -> bool:
        """Take ``n`` tokens if all of them are available right now, otherwise take none."""
        self._check_request(n)
        with self._lock:
            self._refill()
            if self._wait_for(n) > 0.0:
                return False
            self._tokens = max(0.0, self._tokens - n)
            return True

    def time_until_available(self, n: int = 1) -> float:
        """Seconds until ``n`` tokens can be taken (0.0 if they can be taken now)."""
        self._check_request(n)
        with self._lock:
            self._refill()
            return self._wait_for(n)

    def full_for(self, now: float) -> float:
        """Seconds the bucket has been full as of ``now``; a full bucket equals a new one."""
        with self._lock:
            full_since = self._last_refill + (self.capacity - self._tokens) / self.refill_per_sec
            return max(0.0, now - full_since)

    def _check_request(self, n: int) -> None:
        if not 0 < n <= self.capacity:
            raise ValueError(f"cannot take {n!r} tokens from a bucket of capacity {self.capacity:g}")

    def _refill(self) -> None:
        now = self._clock.now()
        if now > self._last_refill:
            earned = (now - self._last_refill) * self.refill_per_sec
            self._tokens = min(self.capacity, self._tokens + earned)
            self._last_refill = now

    def _wait_for(self, n: int) -> float:
        wait = (n - self._tokens) / self.refill_per_sec
        return wait if wait > _SLACK_SECONDS else 0.0


class BucketRegistry:
    """One lazily created ``TokenBucket`` per key, e.g. ``"user:42"`` or ``"GET /search"``.

    ``limits`` maps keys to their ``Limit``; other keys use ``default_limit`` and are not
    throttled at all if there is none. A bucket that has been full for more than ``idle_ttl``
    seconds is forgotten. That is safe because a new bucket starts full, so a key never gets
    more tokens than it was owed.
    """

    def __init__(
        self,
        clock: Clock,
        limits: Optional[Mapping[str, Limit]] = None,
        default_limit: Optional[Limit] = None,
        idle_ttl: float = 300.0,
    ) -> None:
        if not idle_ttl > 0:
            raise ValueError("idle_ttl must be positive")
        self._clock = clock
        self._limits = dict(limits or {})
        self._default_limit = default_limit
        self._idle_ttl = idle_ttl
        self._buckets: Dict[str, TokenBucket] = {}
        self._next_sweep = clock.now() + idle_ttl
        self._lock = threading.Lock()

    def __len__(self) -> int:
        with self._lock:
            return len(self._buckets)

    def try_acquire(self, key: str, n: int = 1) -> bool:
        """Take ``n`` tokens from the bucket of ``key``; always succeeds for unlimited keys."""
        with self._lock:
            bucket = self._bucket(key)
            return True if bucket is None else bucket.try_acquire(n)

    def time_until_available(self, key: str, n: int = 1) -> float:
        """Seconds until the bucket of ``key`` can hand out ``n`` tokens."""
        with self._lock:
            bucket = self._bucket(key)
            return 0.0 if bucket is None else bucket.time_until_available(n)

    def _bucket(self, key: str) -> Optional[TokenBucket]:
        now = self._clock.now()
        if now >= self._next_sweep:
            self._sweep(now)
        bucket = self._buckets.get(key)
        if bucket is None:
            limit = self._limits.get(key, self._default_limit)
            if limit is None:
                return None
            bucket = TokenBucket(limit.capacity, limit.refill_per_sec, self._clock)
            self._buckets[key] = bucket
        return bucket

    def _sweep(self, now: float) -> None:
        stale = [k for k, bucket in self._buckets.items() if bucket.full_for(now) > self._idle_ttl]
        for key in stale:
            del self._buckets[key]
        self._next_sweep = now + self._idle_ttl
