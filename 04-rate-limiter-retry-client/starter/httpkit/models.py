"""Data model shared by the rest of the package."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, Optional


class TransportError(Exception):
    """The request never produced an HTTP response (connection reset, timeout, DNS failure)."""


@dataclass
class Response:
    """An HTTP response as the client sees it."""

    status: int
    body: Any = None
    headers: Dict[str, str] = field(default_factory=dict)

    def header(self, name: str) -> Optional[str]:
        """Return the value of a header, matching the name case-insensitively."""
        wanted = name.lower()
        for key, value in self.headers.items():
            if key.lower() == wanted:
                return value
        return None


@dataclass(frozen=True)
class Limit:
    """``capacity`` requests (also the largest burst), replenished evenly over ``per`` seconds."""

    capacity: float
    per: float = 1.0

    def __post_init__(self) -> None:
        if not self.capacity >= 1 or not self.per > 0:
            raise ValueError(f"need capacity >= 1 and per > 0, got {self.capacity!r}, {self.per!r}")

    @property
    def refill_per_sec(self) -> float:
        return self.capacity / self.per


class RateLimitExceeded(Exception):
    """A request would have to wait longer than allowed for a rate-limit token."""

    def __init__(self, retry_after: float) -> None:
        super().__init__(f"rate limit exceeded, retry in {retry_after:.3f}s")
        self.retry_after = retry_after
