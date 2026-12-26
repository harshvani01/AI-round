"""Parse access-log lines into :class:`LogEvent` objects.

Line format (single spaces between fields)::

    2026-03-14T09:26:53Z GET /orders/1234/items?x=1 200 87ms 512B

``latency`` is ``<integer>ms`` or ``<integer>s``; ``size`` is ``<integer>B``.
"""

from __future__ import annotations

import re
from typing import Iterable, List, Tuple

from .models import LogEvent, ParseResult
from .normalize import endpoint_key
from .timeutil import parse_iso

MAX_SAMPLES = 5

_LINE = re.compile(
    r"(?P<ts>\S+) (?P<method>[A-Za-z]+) (?P<target>/\S*) (?P<status>\d{3}) "
    r"(?P<latency>\d+)(?P<unit>ms|s) (?P<size>\d+)B"
)


class ParseError(ValueError):
    """Raised by :func:`parse_line` for a line that is not a valid log entry."""


def parse_line(line: str) -> LogEvent:
    """Parse one log line; raise :class:`ParseError` if it is malformed."""
    match = _LINE.fullmatch(line.strip())
    if match is None:
        raise ParseError(f"unrecognised log line: {line.strip()[:60]!r}")
    try:
        ts = parse_iso(match.group("ts"))
    except ValueError as exc:
        raise ParseError(str(exc)) from exc
    status = int(match.group("status"))
    if not 100 <= status <= 599:
        raise ParseError(f"status out of range: {status}")
    latency = float(match.group("latency"))
    if match.group("unit") == "s":
        latency *= 1000.0
    method = match.group("method").upper()
    target = match.group("target")
    return LogEvent(
        ts=ts,
        method=method,
        path=target,
        endpoint=endpoint_key(method, target),
        status=status,
        latency_ms=latency,
        size_bytes=int(match.group("size")),
    )


def parse_lines(lines: Iterable[str]) -> ParseResult:
    """Parse many lines. Blank lines are ignored; malformed ones are counted."""
    result = ParseResult()
    for number, line in enumerate(lines, start=1):
        if not line.strip():
            continue
        try:
            result.events.append(parse_line(line))
        except ParseError:
            result.skipped += 1
            if len(result.samples) < MAX_SAMPLES:
                result.samples.append((number, line.rstrip("\n")))
    return result


def parse_file(path: str) -> ParseResult:
    """Parse a log file from disk."""
    with open(path, encoding="utf-8", errors="replace") as handle:
        return parse_lines(handle)
