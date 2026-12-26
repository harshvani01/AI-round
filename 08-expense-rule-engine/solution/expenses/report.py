from __future__ import annotations

from decimal import Decimal
from typing import Dict, List

from .models import Expense, Violation

ZERO = Decimal("0.00")


def summarize(expenses: List[Expense], violations: List[Violation]) -> Dict[str, object]:
    """Totals for a batch of expenses, overall and grouped by category and by trip."""
    total = ZERO
    by_category: Dict[str, Decimal] = {}
    by_trip: Dict[str, Decimal] = {}
    for expense in expenses:
        total += expense.amount
        by_category[expense.category] = by_category.get(expense.category, ZERO) + expense.amount
        by_trip[expense.trip_id] = by_trip.get(expense.trip_id, ZERO) + expense.amount
    return {
        "expense_count": len(expenses),
        "violation_count": len(violations),
        "total": total,
        "by_category": by_category,
        "by_trip": by_trip,
    }


def explain(violation: Violation) -> str:
    """One line per violation in the reasons tree, parents before children, indented."""
    lines: List[str] = []
    _walk(violation, 0, lines)
    return "\n".join(lines)


def _walk(violation: Violation, depth: int, lines: List[str]) -> None:
    prefix = "  " * depth + ("- " if depth else "")
    lines.append(f"{prefix}{violation.rule_id}: {violation.message}")
    for reason in violation.reasons:
        _walk(reason, depth + 1, lines)
