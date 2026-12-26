from __future__ import annotations

from typing import List

from .models import Expense, Violation
from .registry import build_engine

DEFAULT_POLICY = [
    {"type": "max_amount", "id": "restaurant_limit", "category": "restaurant", "limit": "75.00"},
    {"type": "forbidden_category", "id": "no_alcohol", "category": "alcohol"},
    {"type": "max_amount", "id": "single_expense_limit", "limit": "500.00"},
]

_ENGINE = build_engine(DEFAULT_POLICY)


def check_expense(expense: Expense) -> List[Violation]:
    """Return every policy violation for one expense (an empty list when it is fine)."""
    return _ENGINE.evaluate([expense])
