from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any, Optional, Tuple

CENT = Decimal("0.01")
SEVERITIES = ("error", "warning")
_AMOUNT = re.compile(r"[0-9]+(?:\.[0-9]{1,2})?")


def to_money(value: Any) -> Decimal:
    """Read an amount such as "12.5" or 33.33 as an exact two-decimal Decimal.

    Going through str() reads a float as written instead of as its binary expansion,
    and anything that would need rounding (a third decimal, an exponent) is refused.
    """
    text = str(value).strip()
    if not _AMOUNT.fullmatch(text):
        raise ValueError(f"invalid amount {value!r}")
    return Decimal(text).quantize(CENT)


def normalize_category(value: Any) -> str:
    return str(value).strip().lower()


def check_severity(value: Any) -> Any:
    if value not in SEVERITIES:
        raise ValueError(f"severity must be one of {', '.join(SEVERITIES)}, got {value!r}")
    return value


@dataclass(frozen=True)
class Expense:
    id: str
    trip_id: str
    employee: str
    category: str
    amount: Decimal
    incurred_on: date
    description: str = ""


@dataclass(frozen=True)
class Violation:
    rule_id: str
    expense_id: Optional[str]
    message: str
    severity: str = "error"
    trip_id: Optional[str] = None
    reasons: Tuple["Violation", ...] = ()

    def __post_init__(self) -> None:
        check_severity(self.severity)
