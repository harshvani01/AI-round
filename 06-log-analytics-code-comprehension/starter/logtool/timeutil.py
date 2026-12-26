"""Time helpers. Every timestamp inside logtool is UTC epoch seconds."""

from __future__ import annotations

import re
from datetime import datetime, timezone

_ISO_UTC = re.compile(r"(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z")


def parse_iso(text: str) -> int:
    """Parse ``YYYY-MM-DDTHH:MM:SSZ`` into epoch seconds.

    Raises ValueError for anything else, including dates that do not exist.
    """
    match = _ISO_UTC.fullmatch(text)
    if match is None:
        raise ValueError(f"not a UTC ISO-8601 timestamp: {text!r}")
    year, month, day, hour, minute, second = (int(part) for part in match.groups())
    moment = datetime(year, month, day, hour, minute, second, tzinfo=timezone.utc)
    return int(moment.timestamp())


def format_iso(ts: float) -> str:
    """Format epoch seconds as ``YYYY-MM-DDTHH:MM:SSZ``; fractions are dropped."""
    moment = datetime.fromtimestamp(ts, tz=timezone.utc)
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")
