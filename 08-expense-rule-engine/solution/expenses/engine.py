from __future__ import annotations

from dataclasses import replace
from typing import Dict, Iterable, List, Tuple

from .models import SEVERITIES, Expense, Violation
from .rules import TRIP, Context, Rule, check_scope


class Engine:
    """Runs rules over expenses; knows nothing about any particular rule."""

    def __init__(self, rules: Iterable[Rule]) -> None:
        self.rules = tuple(rules)
        for rule in self.rules:
            check_scope(rule)

    def evaluate(self, expenses: Iterable[Expense]) -> List[Violation]:
        """Violations ordered by severity, trip, trip-level before expense-level, then ids."""
        found: List[Violation] = []
        for trip_id, trip_expenses in _group_by_trip(expenses).items():
            for rule in self.rules:
                for ctx in _contexts(rule, trip_id, trip_expenses):
                    found.extend(_stamp(rule.evaluate(ctx), trip_id))
        return sorted(found, key=_order)


def _group_by_trip(expenses: Iterable[Expense]) -> Dict[str, Tuple[Expense, ...]]:
    groups: Dict[str, List[Expense]] = {}
    for expense in expenses:
        groups.setdefault(expense.trip_id, []).append(expense)
    return {trip_id: tuple(members) for trip_id, members in groups.items()}


def _contexts(rule: Rule, trip_id: str, expenses: Tuple[Expense, ...]) -> List[Context]:
    if rule.scope == TRIP:
        return [Context(trip_id, expenses)]
    return [Context(trip_id, expenses, expense) for expense in expenses]


def _stamp(violations: List[Violation], trip_id: str) -> List[Violation]:
    return [v if v.trip_id is not None else replace(v, trip_id=trip_id) for v in violations]


def _order(violation: Violation) -> Tuple[int, str, bool, str, str, str]:
    return (
        SEVERITIES.index(violation.severity),
        violation.trip_id or "",
        violation.expense_id is not None,
        violation.expense_id or "",
        violation.rule_id,
        violation.message,
    )
