from __future__ import annotations

from typing import List

from .models import Expense, Violation

RESTAURANT_LIMIT = 75.0
SINGLE_EXPENSE_LIMIT = 500.0


def check_expense(expense: Expense) -> List[Violation]:
    """Return every policy violation for one expense (an empty list when it is fine)."""
    violations: List[Violation] = []

    if expense.category == "restaurant" and expense.amount >= RESTAURANT_LIMIT:
        violations.append(
            Violation(
                "restaurant_limit",
                expense.id,
                f"restaurant expense {expense.amount:.2f} exceeds {RESTAURANT_LIMIT:.2f}",
            )
        )

    if expense.category == "alcohol":
        violations.append(Violation("no_alcohol", expense.id, "alcohol is not reimbursable"))

    if expense.amount > SINGLE_EXPENSE_LIMIT:
        violations.append(
            Violation(
                "single_expense_limit",
                expense.id,
                f"expense {expense.amount:.2f} exceeds {SINGLE_EXPENSE_LIMIT:.2f}",
            )
        )

    return violations
