"""Test doubles and assertion helpers shared by the test modules."""
from __future__ import annotations

import time
from typing import Any, Dict, List, NamedTuple, Optional, Sequence

from httpkit import FakeClock, Response


def _forbid_real_sleep(seconds: float) -> None:
    raise AssertionError(f"time.sleep({seconds}) called: wait through the injected Clock instead")


# Code that really sleeps would stall the suite (the fake clock never advances), so fail loudly.
time.sleep = _forbid_real_sleep


class Call(NamedTuple):
    time: float
    method: str
    path: str
    json: Any
    headers: Optional[Dict[str, str]]


class FakeTransport:
    """Replays scripted outcomes (responses or exceptions) and records every call it gets.

    Once the script is used up, every further call receives ``default``.
    """

    def __init__(
        self,
        clock: FakeClock,
        script: Sequence[Any] = (),
        default: Optional[Response] = None,
    ) -> None:
        self.clock = clock
        self.script = list(script)
        self.default = default if default is not None else Response(200)
        self.calls: List[Call] = []

    @property
    def times(self) -> List[float]:
        return [call.time for call in self.calls]

    def send(
        self,
        method: str,
        path: str,
        json: Any = None,
        headers: Optional[Dict[str, str]] = None,
    ) -> Response:
        self.calls.append(Call(self.clock.now(), method, path, json, headers))
        outcome = self.script.pop(0) if self.script else self.default
        if isinstance(outcome, BaseException):
            raise outcome
        return outcome


def drain(bucket: Any, n: int = 1, limit: int = 10_000) -> int:
    """Take ``n`` tokens at a time until the bucket refuses; return how many takes succeeded."""
    taken = 0
    while bucket.try_acquire(n):
        taken += 1
        if taken >= limit:
            raise AssertionError(f"bucket still hands out tokens after {limit} takes")
    return taken


def assert_close(test: Any, got: Sequence[float], want: Sequence[float], label: str) -> None:
    """Compare two short lists of floats, stopping at the first mismatch with a one-line message."""
    test.assertEqual(len(got), len(want), f"{label}: wanted {list(want)[:6]}, got {list(got)[:6]}")
    for position, (g, w) in enumerate(zip(got, want)):
        test.assertAlmostEqual(g, w, places=6, msg=f"{label}: position={position}")
