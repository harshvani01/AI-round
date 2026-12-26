from __future__ import annotations

import random
import unittest
from decimal import Decimal
from typing import Any, Dict, Iterator, List, Optional, Tuple

import expenses as ex

FRIDAY = "2026-01-02"
SATURDAY = "2026-01-03"
SUNDAY = "2026-01-04"
MONDAY = "2026-01-05"
WEEKDAY = "2026-01-07"

CATEGORY_SPELLINGS = {
    "restaurant": ["restaurant", "Restaurant", "  RESTAURANT ", "restaurant\t"],
    "alcohol": ["alcohol", "Alcohol ", "ALCOHOL"],
    "taxi": ["taxi", "Taxi"],
    "hotel": ["hotel", " Hotel"],
}
BOUNDARY_CENTS = (0, 1, 7499, 7500, 7501, 49999, 50000, 50001)


class ExpenseTestCase(unittest.TestCase):
    """A TestCase whose failed list comparisons name only the first difference.

    The default report diffs every element, which is slow and floods the terminal on long lists.
    """

    def assertSequenceEqual(self, seq1, seq2, msg=None, seq_type=None):
        if seq1 == seq2:
            return
        summary = f"got {len(seq1)} items, expected {len(seq2)}"
        for position, (got, expected) in enumerate(zip(seq1, seq2)):
            if got != expected:
                summary += f"; first difference at position {position}: {got!r} != {expected!r}"
                break
        else:
            longer = seq1 if len(seq1) > len(seq2) else seq2
            summary += f"; first extra item: {longer[min(len(seq1), len(seq2))]!r}"
        self.fail(f"{summary} : {msg}" if msg else summary)


def money(text: str) -> Decimal:
    return Decimal(text)


def cents_text(cents: int) -> str:
    return "%d.%02d" % divmod(cents, 100)


def row(**fields: Any) -> Dict[str, Any]:
    base = {
        "id": "e1",
        "trip_id": "t1",
        "employee": "ana",
        "category": "taxi",
        "amount": "10.00",
        "incurred_on": WEEKDAY,
    }
    base.update(fields)
    return base


def build(*specs: Dict[str, Any]) -> List[Any]:
    # ids default to e1, e2, ... in the order given
    rows = [row(**{"id": "e%d" % index, **spec}) for index, spec in enumerate(specs, start=1)]
    return ex.load_expenses(rows)


def one(**fields: Any) -> Any:
    return build(fields)[0]


def keys(violations: List[Any]) -> List[Tuple[str, Optional[str]]]:
    pairs = [(v.rule_id, v.expense_id) for v in violations]
    return sorted(pairs, key=lambda pair: (pair[0], pair[1] or ""))


def expected_rule_ids(category: str, cents: int) -> List[str]:
    # the legacy policy restated independently, in integer cents
    found = []
    if category == "restaurant" and cents > 7500:
        found.append("restaurant_limit")
    if category == "alcohol":
        found.append("no_alcohol")
    if cents > 50000:
        found.append("single_expense_limit")
    return sorted(found)


def random_policy_cases(seed: int, count: int) -> Iterator[Tuple[str, str, int]]:
    rng = random.Random(seed)
    categories = sorted(CATEGORY_SPELLINGS)
    for _ in range(count):
        category = rng.choice(categories)
        spelling = rng.choice(CATEGORY_SPELLINGS[category])
        if rng.random() < 0.5:
            cents = rng.choice(BOUNDARY_CENTS)
        else:
            cents = rng.randint(1, 70000)
        yield category, spelling, cents


def split_cap(rng: random.Random, cap_cents: int, parts: int) -> List[int]:
    # `parts` positive amounts that add up to exactly cap_cents
    cuts = sorted(rng.sample(range(1, cap_cents), parts - 1))
    return [after - before for before, after in zip([0] + cuts, cuts + [cap_cents])]
