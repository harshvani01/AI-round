"""Time sources. Library code reads the time and waits only through a ``Clock``."""
from __future__ import annotations

import time
from typing import List, Protocol


class Clock(Protocol):
    def now(self) -> float:
        """Seconds on a monotonic scale; only differences are meaningful."""

    def sleep(self, seconds: float) -> None:
        """Block for ``seconds``."""


class SystemClock:
    """The real clock."""

    def now(self) -> float:
        return time.monotonic()

    def sleep(self, seconds: float) -> None:
        time.sleep(seconds)


class FakeClock:
    """A clock that only moves when told to; ``sleep`` advances it instantly.

    Every sleep is recorded in ``sleeps``. More than ``max_sleeps`` calls raise ``RuntimeError``
    so that a runaway wait loop fails a test instead of hanging it.
    """

    def __init__(self, start: float = 0.0, max_sleeps: int = 10_000) -> None:
        self._now = float(start)
        self._max_sleeps = max_sleeps
        self.sleeps: List[float] = []

    def now(self) -> float:
        return self._now

    def sleep(self, seconds: float) -> None:
        if len(self.sleeps) >= self._max_sleeps:
            raise RuntimeError(f"FakeClock: more than {self._max_sleeps} sleeps (runaway wait loop?)")
        self.advance(seconds)
        self.sleeps.append(seconds)

    def advance(self, seconds: float) -> None:
        if not seconds >= 0:
            raise ValueError(f"time can only move forward, got {seconds!r}")
        self._now += seconds
