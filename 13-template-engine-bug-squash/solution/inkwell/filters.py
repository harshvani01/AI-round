"""Built-in filters and HTML escaping."""
from __future__ import annotations

import html
from typing import Any, Callable, Dict, Iterable


class SafeText(str):
    """Text that is HTML already and must not be escaped again."""


def escape(value: Any) -> str:
    """Return ``value`` as text that is safe to place in HTML."""
    return value if isinstance(value, SafeText) else html.escape(str(value))


def default(value: Any, fallback: Any = "") -> Any:
    """Replace a variable that is missing or ``none``; every other value is kept, also ``0``."""
    return fallback if value is None else value


def join(values: Iterable[Any], separator: str = "") -> str:
    return separator.join(str(value) for value in values)


def money(cents: float) -> str:
    """Format an amount in cents: ``123456`` becomes ``1,234.56``."""
    whole = round(cents)
    units, rest = divmod(abs(whole), 100)
    return f"{'-' if whole < 0 else ''}{units:,}.{rest:02d}"


FILTERS: Dict[str, Callable[..., Any]] = {
    "default": default,
    "join": join,
    "length": len,
    "lower": lambda value: str(value).lower(),
    "money": money,
    "replace": lambda value, old, new: str(value).replace(old, new),
    "safe": SafeText,
    "trim": lambda value: str(value).strip(),
    "upper": lambda value: str(value).upper(),
}
