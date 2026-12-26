from __future__ import annotations

from datetime import date
from typing import Any, List, Mapping

from .models import Expense, normalize_category, to_money

REQUIRED_FIELDS = ("id", "trip_id", "employee", "category", "amount", "incurred_on")


def load_expenses(rows: List[Mapping[str, Any]]) -> List[Expense]:
    """Turn raw rows (for example parsed CSV or JSON) into expenses.

    Raises ValueError("row N: ...") for the first row that is incomplete or malformed.
    """
    return [_load_row(number, row) for number, row in enumerate(rows, start=1)]


def _text(row: Mapping[str, Any], name: str) -> str:
    value = row.get(name)
    return "" if value is None else str(value).strip()


def _load_row(number: int, row: Mapping[str, Any]) -> Expense:
    missing = [name for name in REQUIRED_FIELDS if not _text(row, name)]
    if missing:
        raise ValueError(f"row {number}: missing {', '.join(missing)}")

    raw_amount = _text(row, "amount")
    try:
        amount = to_money(raw_amount)
    except ValueError:
        raise ValueError(f"row {number}: invalid amount {raw_amount!r}") from None

    try:
        incurred_on = date.fromisoformat(_text(row, "incurred_on"))
    except ValueError:
        raise ValueError(f"row {number}: invalid date {row['incurred_on']!r}") from None

    return Expense(
        id=_text(row, "id"),
        trip_id=_text(row, "trip_id"),
        employee=_text(row, "employee"),
        category=normalize_category(row["category"]),
        amount=amount,
        incurred_on=incurred_on,
        description=_text(row, "description"),
    )
