from __future__ import annotations

import json
import random
import unittest
from decimal import Decimal

import expenses as ex
from helpers import SATURDAY, SUNDAY, ExpenseTestCase, build, money, row

POLICY_JSON = """
[
  {"type": "max_amount", "id": "restaurant_limit", "category": "restaurant", "limit": "75.00"},
  {"type": "forbidden_category", "id": "no_alcohol", "category": "alcohol"},
  {"type": "max_amount", "id": "single_expense_limit", "limit": "500.00"},
  {"type": "max_trip_total", "id": "trip_budget", "limit": "2000.00"},
  {"type": "max_per_category_per_trip", "id": "hotel_budget",
   "category": "hotel", "limit": "600.00"},
  {"type": "all_of", "id": "weekend_restaurant_spend",
   "rules": [
     {"type": "max_amount", "category": "restaurant", "limit": "75.00"},
     {"type": "on_weekend"}
   ]},
  {"type": "all_of", "id": "weekday_big_spend",
   "rules": [
     {"type": "max_amount", "limit": "200.00"},
     {"type": "not", "rule": {"type": "on_weekend"}}
   ]}
]
"""

ORDER_CONFIGS = [
    {"type": "max_amount", "id": "limit_a", "limit": "50.00"},
    {"type": "max_amount", "id": "limit_b", "limit": "60.00", "severity": "warning"},
    {"type": "forbidden_category", "id": "alcohol_ban", "category": "alcohol"},
    {"type": "max_trip_total", "id": "trip_budget", "limit": "100.00"},
    {"type": "max_trip_total", "id": "trip_budget_soft", "limit": "100.00", "severity": "warning"},
]
ORDER_ROWS = [
    row(id="e1", trip_id="t2", category="alcohol", amount="70.00"),
    row(id="e2", trip_id="t1", category="taxi", amount="90.00"),
    row(id="e3", trip_id="t1", category="hotel", amount="60.00"),
]
EXPECTED_ORDER = [
    ("trip_budget", "t1", None),
    ("limit_a", "t1", "e2"),
    ("limit_a", "t1", "e3"),
    ("alcohol_ban", "t2", "e1"),
    ("limit_a", "t2", "e1"),
    ("trip_budget_soft", "t1", None),
    ("limit_b", "t1", "e2"),
    ("limit_b", "t2", "e1"),
]


class WeekendSpend:
    # a rule type the engine has never heard of: it only follows the rule contract
    scope = "trip"

    def __init__(self, limit, rule_id="weekend_spend"):
        self.limit = limit
        self.rule_id = rule_id

    def evaluate(self, ctx):
        weekend = [e.amount for e in ctx.expenses if e.incurred_on.weekday() >= 5]
        total = sum(weekend, Decimal("0.00"))
        if total <= self.limit:
            return []
        return [ex.Violation(self.rule_id, None, f"weekend spend {total} exceeds {self.limit}")]


def weekend_spend_factory(config):
    return WeekendSpend(Decimal(config["limit"]))


def registry_with_weekend_spend():
    registry = ex.default_registry()
    registry.register("weekend_spend", weekend_spend_factory)
    return registry


def policy_by_hand():
    return ex.Engine(
        [
            ex.MaxAmount("restaurant", money("75.00"), rule_id="restaurant_limit"),
            ex.ForbiddenCategory("alcohol", rule_id="no_alcohol"),
            ex.MaxAmount(None, money("500.00"), rule_id="single_expense_limit"),
            ex.MaxTripTotal(money("2000.00"), rule_id="trip_budget"),
            ex.MaxPerCategoryPerTrip("hotel", money("600.00"), rule_id="hotel_budget"),
            ex.AllOf(
                ex.MaxAmount("restaurant", money("75.00")),
                ex.OnWeekend(),
                rule_id="weekend_restaurant_spend",
            ),
            ex.AllOf(
                ex.MaxAmount(None, money("200.00")),
                ex.Not(ex.OnWeekend()),
                rule_id="weekday_big_spend",
            ),
        ]
    )


def sample_expenses():
    return build(
        {"trip_id": "t1", "category": "restaurant", "amount": "80.00", "incurred_on": SATURDAY},
        {"trip_id": "t1", "category": "alcohol", "amount": "12.00"},
        {"trip_id": "t1", "category": "hotel", "amount": "700.00"},
        {"trip_id": "t2", "category": "flight", "amount": "1500.00"},
        {"trip_id": "t2", "category": "flight", "amount": "600.00", "incurred_on": SUNDAY},
    )


def shape(violations):
    return [(v.rule_id, v.trip_id, v.expense_id) for v in violations]


class RegistryTests(ExpenseTestCase):
    def test_engine_is_built_from_plain_json_config(self):
        from_config = ex.build_engine(json.loads(POLICY_JSON)).evaluate(sample_expenses())
        by_hand = policy_by_hand().evaluate(sample_expenses())
        got, want = shape(from_config), shape(by_hand)
        self.assertEqual(len(got), len(want), "config-built and hand-built engines disagree")
        for position, (found, expected) in enumerate(zip(got, want)):
            self.assertEqual(found, expected, f"position={position}")
        self.assertEqual(
            {rule_id for rule_id, _, _ in got},
            {
                "restaurant_limit",
                "no_alcohol",
                "single_expense_limit",
                "trip_budget",
                "hotel_budget",
                "weekend_restaurant_spend",
                "weekday_big_spend",
            },
        )

    def test_unknown_rule_type_is_rejected_with_a_helpful_message(self):
        with self.assertRaises(ValueError) as caught:
            ex.build_engine([{"type": "max_amnt", "limit": "5.00"}])
        message = str(caught.exception)
        self.assertIn("max_amnt", message)
        self.assertIn("max_amount", message)

    def test_invalid_configs_are_rejected(self):
        bad_configs = [
            "max_amount",
            {"limit": "5.00"},
            {"type": "max_amount"},
            {"type": "max_amount", "limit": "lots"},
            {"type": "max_amount", "limit": "-5.00"},
            {"type": "max_amount", "limit": "5.00", "severity": "fatal"},
            {"type": "forbidden_category"},
            {"type": "not"},
            {"type": "all_of", "rules": []},
            {"type": "all_of", "rules": [{"type": "nope"}]},
        ]
        for config in bad_configs:
            with self.assertRaises(ValueError, msg=f"config={config!r}"):
                ex.build_engine([config])
        with self.assertRaises(ValueError) as caught:
            ex.build_engine([{"type": "max_amount", "category": "taxi"}])
        self.assertIn("limit", str(caught.exception))

    def test_new_rule_type_can_be_registered_without_touching_the_engine(self):
        engine = ex.build_engine(
            [{"type": "weekend_spend", "limit": "100.00"}], registry_with_weekend_spend()
        )
        loaded = build(
            {"trip_id": "t1", "amount": "60.00", "incurred_on": SATURDAY},
            {"trip_id": "t1", "amount": "50.00", "incurred_on": SUNDAY},
            {"trip_id": "t1", "amount": "900.00"},
            {"trip_id": "t2", "amount": "100.00", "incurred_on": SATURDAY},
            {"trip_id": "t3", "amount": "900.00"},
        )
        self.assertEqual(shape(engine.evaluate(loaded)), [("weekend_spend", "t1", None)])

    def test_registered_rule_types_nest_inside_composites(self):
        config = {
            "type": "all_of",
            "id": "big_weekend_trip",
            "rules": [
                {"type": "weekend_spend", "limit": "100.00"},
                {"type": "max_trip_total", "limit": "500.00"},
            ],
        }
        engine = ex.build_engine([config], registry_with_weekend_spend())
        loaded = build(
            {"trip_id": "t1", "amount": "60.00", "incurred_on": SATURDAY},
            {"trip_id": "t1", "amount": "50.00", "incurred_on": SUNDAY},
            {"trip_id": "t1", "amount": "900.00"},
            {"trip_id": "t2", "amount": "120.00", "incurred_on": SATURDAY},
            {"trip_id": "t3", "amount": "900.00"},
        )
        found = engine.evaluate(loaded)
        self.assertEqual(shape(found), [("big_weekend_trip", "t1", None)])
        self.assertEqual(
            [reason.rule_id for reason in found[0].reasons], ["weekend_spend", "max_trip_total"]
        )

    def test_severity_comes_from_the_config_and_defaults_to_error(self):
        engine = ex.build_engine(
            [
                {"type": "max_amount", "id": "soft_limit", "limit": "100.00", "severity": "warning"},
                {"type": "max_amount", "id": "hard_limit", "limit": "500.00"},
                {"type": "weekend_spend", "limit": "50.00", "severity": "warning"},
            ],
            registry_with_weekend_spend(),
        )
        found = engine.evaluate(build({"amount": "600.00", "incurred_on": SATURDAY}))
        self.assertEqual(
            {v.rule_id: v.severity for v in found},
            {"soft_limit": "warning", "hard_limit": "error", "weekend_spend": "warning"},
        )

    def test_registries_are_independent_and_reject_duplicates(self):
        configured = registry_with_weekend_spend()
        fresh = ex.default_registry()
        with self.assertRaises(ValueError, msg="a fresh registry must not know weekend_spend"):
            ex.build_engine([{"type": "weekend_spend", "limit": "1.00"}], fresh)
        with self.assertRaises(ValueError, msg="registering the same type twice"):
            configured.register("weekend_spend", weekend_spend_factory)
        with self.assertRaises(ValueError, msg="shadowing a built-in type"):
            configured.register("max_amount", weekend_spend_factory)
        ex.build_engine([{"type": "max_amount", "limit": "1.00"}], fresh)

    def test_engine_rejects_rules_with_an_unknown_scope(self):
        class Broken:
            rule_id = "broken"
            scope = "galaxy"

            def evaluate(self, ctx):
                return []

        with self.assertRaises(ValueError):
            ex.Engine([Broken()])

    def test_output_order_is_deterministic(self):
        for seed in range(40):
            rng = random.Random(seed)
            configs = list(ORDER_CONFIGS)
            rows = list(ORDER_ROWS)
            rng.shuffle(configs)
            rng.shuffle(rows)
            found = ex.build_engine(configs).evaluate(ex.load_expenses(rows))
            got = shape(found)
            self.assertEqual(len(got), len(EXPECTED_ORDER), f"seed={seed} number of violations")
            for position, (violation, expected) in enumerate(zip(got, EXPECTED_ORDER)):
                self.assertEqual(violation, expected, f"seed={seed} position={position}")


if __name__ == "__main__":
    unittest.main()
