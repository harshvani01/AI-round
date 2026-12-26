from __future__ import annotations

from typing import Dict, List

from .models import Expense, Violation


def summarize(expenses: List[Expense], violations: List[Violation]) -> Dict[str, object]:
    """Totals for a batch of expenses, overall and grouped by category and by trip."""
    total = 0.0
    by_category: Dict[str, float] = {}
    by_trip: Dict[str, float] = {}
    for expense in expenses:
        total += expense.amount
        by_category[expense.category] = by_category.get(expense.category, 0.0) + expense.amount
        by_trip[expense.trip_id] = by_trip.get(expense.trip_id, 0.0) + expense.amount
    return {
        "expense_count": len(expenses),
        "violation_count": len(violations),
        "total": total,
        "by_category": by_category,
        "by_trip": by_trip,
    }
