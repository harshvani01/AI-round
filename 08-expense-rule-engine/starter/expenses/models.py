from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Optional


@dataclass(frozen=True)
class Expense:
    id: str
    trip_id: str
    employee: str
    category: str
    amount: float
    incurred_on: date
    description: str = ""


@dataclass(frozen=True)
class Violation:
    rule_id: str
    expense_id: Optional[str]
    message: str
