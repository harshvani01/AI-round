from __future__ import annotations

from dataclasses import dataclass, replace
from decimal import Decimal
from typing import Any, Iterable, List, Optional, Protocol, Tuple

from .models import Expense, Violation, check_severity, normalize_category, to_money

EXPENSE = "expense"
TRIP = "trip"
SCOPES = (EXPENSE, TRIP)


@dataclass(frozen=True)
class Context:
    """What a rule is shown: one trip, and (for expense-scope rules) one of its expenses."""

    trip_id: str
    expenses: Tuple[Expense, ...]
    expense: Optional[Expense] = None


class Rule(Protocol):
    """Anything with these three members is a rule; no base class to inherit from.

    An expense-scope rule runs once per expense, a trip-scope rule once per trip.
    It returns its violations, or an empty list when it does not fire.
    """

    rule_id: str
    scope: str

    def evaluate(self, ctx: Context) -> List[Violation]: ...


def check_scope(rule: Any) -> str:
    if rule.scope not in SCOPES:
        raise ValueError(f"rule {rule.rule_id!r} has unknown scope {rule.scope!r}")
    return rule.scope


def _category(value: Any) -> str:
    category = normalize_category(value)
    if not category:
        raise ValueError("category must not be blank")
    return category


def _total(expenses: Iterable[Expense]) -> Decimal:
    return sum((expense.amount for expense in expenses), Decimal("0.00"))


class MaxAmount:
    scope = EXPENSE

    def __init__(self, category: Optional[str], limit: Any, *, rule_id: str = "max_amount") -> None:
        self.category = None if category is None else _category(category)
        self.limit = to_money(limit)
        self.rule_id = rule_id

    def evaluate(self, ctx: Context) -> List[Violation]:
        expense = ctx.expense
        if self.category is not None and expense.category != self.category:
            return []
        if expense.amount <= self.limit:
            return []
        where = "" if self.category is None else f" for category {self.category}"
        message = f"amount {expense.amount} exceeds {self.limit}{where}"
        return [Violation(self.rule_id, expense.id, message)]


class ForbiddenCategory:
    scope = EXPENSE

    def __init__(self, category: str, *, rule_id: str = "forbidden_category") -> None:
        self.category = _category(category)
        self.rule_id = rule_id

    def evaluate(self, ctx: Context) -> List[Violation]:
        expense = ctx.expense
        if expense.category != self.category:
            return []
        return [Violation(self.rule_id, expense.id, f"category {self.category} is not allowed")]


class OnWeekend:
    scope = EXPENSE

    def __init__(self, *, rule_id: str = "on_weekend") -> None:
        self.rule_id = rule_id

    def evaluate(self, ctx: Context) -> List[Violation]:
        expense = ctx.expense
        if expense.incurred_on.weekday() < 5:
            return []
        message = f"incurred on a weekend ({expense.incurred_on.isoformat()})"
        return [Violation(self.rule_id, expense.id, message)]


class MaxTripTotal:
    scope = TRIP

    def __init__(self, limit: Any, *, rule_id: str = "max_trip_total") -> None:
        self.limit = to_money(limit)
        self.rule_id = rule_id

    def evaluate(self, ctx: Context) -> List[Violation]:
        total = _total(ctx.expenses)
        if total <= self.limit:
            return []
        message = f"trip {ctx.trip_id} total {total} exceeds {self.limit}"
        return [Violation(self.rule_id, None, message)]


class MaxPerCategoryPerTrip:
    scope = TRIP

    def __init__(
        self, category: str, limit: Any, *, rule_id: str = "max_per_category_per_trip"
    ) -> None:
        self.category = _category(category)
        self.limit = to_money(limit)
        self.rule_id = rule_id

    def evaluate(self, ctx: Context) -> List[Violation]:
        total = _total(e for e in ctx.expenses if e.category == self.category)
        if total <= self.limit:
            return []
        message = f"trip {ctx.trip_id} {self.category} total {total} exceeds {self.limit}"
        return [Violation(self.rule_id, None, message)]


def _composite_scope(rules: Tuple[Rule, ...]) -> str:
    scopes = {check_scope(rule) for rule in rules}
    return TRIP if scopes == {TRIP} else EXPENSE


def _composite_violation(
    rule: Any, ctx: Context, message: str, reasons: List[Violation]
) -> List[Violation]:
    expense_id = ctx.expense.id if ctx.expense is not None else None
    return [Violation(rule.rule_id, expense_id, message, reasons=tuple(reasons))]


class AllOf:
    """Fires when every child fires; its reasons are all of the children's violations."""

    def __init__(self, *rules: Rule, rule_id: str = "all_of") -> None:
        if not rules:
            raise ValueError("all_of needs at least one rule")
        self.rules = tuple(rules)
        self.rule_id = rule_id
        self.scope = _composite_scope(self.rules)

    def evaluate(self, ctx: Context) -> List[Violation]:
        reasons: List[Violation] = []
        for rule in self.rules:
            found = rule.evaluate(ctx)
            if not found:
                return []
            reasons.extend(found)
        return _composite_violation(self, ctx, "all conditions hold", reasons)


class AnyOf:
    """Fires when at least one child fires; its reasons are only the children that did."""

    def __init__(self, *rules: Rule, rule_id: str = "any_of") -> None:
        if not rules:
            raise ValueError("any_of needs at least one rule")
        self.rules = tuple(rules)
        self.rule_id = rule_id
        self.scope = _composite_scope(self.rules)

    def evaluate(self, ctx: Context) -> List[Violation]:
        reasons: List[Violation] = []
        for rule in self.rules:
            reasons.extend(rule.evaluate(ctx))
        if not reasons:
            return []
        return _composite_violation(self, ctx, "at least one condition holds", reasons)


class Not:
    """Fires when its child does not; there is nothing to explain, so no reasons."""

    def __init__(self, rule: Rule, *, rule_id: str = "not") -> None:
        self.rule = rule
        self.rule_id = rule_id
        self.scope = check_scope(rule)

    def evaluate(self, ctx: Context) -> List[Violation]:
        if self.rule.evaluate(ctx):
            return []
        message = f"condition {self.rule.rule_id} does not hold"
        return _composite_violation(self, ctx, message, [])


class WithSeverity:
    """Re-labels the violations of any rule, so severity never needs a per-rule parameter."""

    def __init__(self, rule: Rule, severity: str) -> None:
        self.rule = rule
        self.severity = check_severity(severity)
        self.rule_id = rule.rule_id
        self.scope = check_scope(rule)

    def evaluate(self, ctx: Context) -> List[Violation]:
        return [replace(found, severity=self.severity) for found in self.rule.evaluate(ctx)]
