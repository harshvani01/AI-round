from __future__ import annotations

import unittest

import expenses as ex
from helpers import (
    FRIDAY,
    MONDAY,
    SATURDAY,
    SUNDAY,
    WEEKDAY,
    ExpenseTestCase,
    build,
    keys,
    money,
)


def weekend_restaurant_spend():
    return ex.AllOf(
        ex.MaxAmount("restaurant", money("75.00")),
        ex.OnWeekend(),
        rule_id="weekend_restaurant_spend",
    )


def suspicious():
    return ex.AnyOf(
        ex.ForbiddenCategory("alcohol"),
        ex.MaxAmount(None, money("500.00")),
        rule_id="suspicious",
    )


def indentation(line):
    return len(line) - len(line.lstrip())


class CompositeRuleTests(ExpenseTestCase):
    def test_all_of_requires_every_condition(self):
        engine = ex.Engine([weekend_restaurant_spend()])
        cases = [
            ("restaurant", "80.00", SATURDAY, True),
            ("restaurant", "80.00", SUNDAY, True),
            ("restaurant", "80.00", FRIDAY, False),
            ("restaurant", "80.00", MONDAY, False),
            ("restaurant", "80.00", WEEKDAY, False),
            ("restaurant", "75.00", SATURDAY, False),
            ("taxi", "80.00", SATURDAY, False),
        ]
        for category, amount, day, fires in cases:
            loaded = build({"category": category, "amount": amount, "incurred_on": day})
            found = engine.evaluate(loaded)
            self.assertEqual(len(found), 1 if fires else 0, f"{category} {amount} on {day}")
            if fires:
                self.assertEqual(
                    (found[0].rule_id, found[0].expense_id), ("weekend_restaurant_spend", "e1")
                )

    def test_any_of_requires_at_least_one_condition(self):
        engine = ex.Engine([suspicious()])
        cases = [
            ("alcohol", "5.00", True),
            ("hotel", "500.01", True),
            ("alcohol", "900.00", True),
            ("hotel", "500.00", False),
        ]
        for category, amount, fires in cases:
            found = engine.evaluate(build({"category": category, "amount": amount}))
            self.assertEqual(len(found), 1 if fires else 0, f"{category} {amount}")

    def test_not_inverts_a_condition(self):
        not_alcohol = ex.Engine([ex.Not(ex.ForbiddenCategory("alcohol"), rule_id="not_alcohol")])
        found = keys(not_alcohol.evaluate(build({"category": "alcohol"}, {"category": "taxi"})))
        self.assertEqual(found, [("not_alcohol", "e2")])

        weekday_big_spend = ex.AllOf(
            ex.MaxAmount(None, money("200.00")),
            ex.Not(ex.OnWeekend()),
            rule_id="weekday_big_spend",
        )
        engine = ex.Engine([weekday_big_spend])
        cases = [("300.00", WEEKDAY, True), ("300.00", SATURDAY, False), ("100.00", WEEKDAY, False)]
        for amount, day, fires in cases:
            found = engine.evaluate(build({"amount": amount, "incurred_on": day}))
            self.assertEqual(len(found), 1 if fires else 0, f"{amount} on {day}")

    def test_composites_nest_to_any_depth(self):
        rule = ex.AnyOf(
            ex.AllOf(ex.ForbiddenCategory("alcohol"), ex.Not(ex.OnWeekend())),
            ex.AllOf(ex.MaxAmount("restaurant", money("75.00")), ex.OnWeekend()),
            rule_id="nested",
        )
        engine = ex.Engine([rule])
        for category in ("alcohol", "restaurant", "taxi"):
            for cents in (7500, 7501):
                for day in (WEEKDAY, SATURDAY):
                    weekend = day == SATURDAY
                    fires = (category == "alcohol" and not weekend) or (
                        category == "restaurant" and cents > 7500 and weekend
                    )
                    amount = "%d.%02d" % divmod(cents, 100)
                    found = engine.evaluate(
                        build({"category": category, "amount": amount, "incurred_on": day})
                    )
                    self.assertEqual(len(found), 1 if fires else 0, f"{category} {amount} {day}")

    def test_violation_reasons_list_the_conditions_that_fired(self):
        loaded = build({"category": "restaurant", "amount": "80.00", "incurred_on": SATURDAY})
        found = ex.Engine([weekend_restaurant_spend()]).evaluate(loaded)[0]
        self.assertEqual([r.rule_id for r in found.reasons], ["max_amount", "on_weekend"])

        engine = ex.Engine([suspicious()])
        both = engine.evaluate(build({"category": "alcohol", "amount": "900.00"}))[0]
        first_only = engine.evaluate(build({"category": "alcohol", "amount": "9.00"}))[0]
        self.assertEqual([r.rule_id for r in both.reasons], ["forbidden_category", "max_amount"])
        self.assertEqual([r.rule_id for r in first_only.reasons], ["forbidden_category"])

    def test_nested_composites_produce_a_tree_of_reasons(self):
        policy = ex.AnyOf(weekend_restaurant_spend(), ex.ForbiddenCategory("alcohol"), rule_id="policy")
        loaded = build({"category": "restaurant", "amount": "80.00", "incurred_on": SATURDAY})
        top = ex.Engine([policy]).evaluate(loaded)[0]
        self.assertEqual(top.rule_id, "policy")
        self.assertEqual([r.rule_id for r in top.reasons], ["weekend_restaurant_spend"])
        inner = top.reasons[0]
        self.assertEqual([r.rule_id for r in inner.reasons], ["max_amount", "on_weekend"])

    def test_explain_renders_the_reasons_indented(self):
        policy = ex.AnyOf(weekend_restaurant_spend(), ex.ForbiddenCategory("alcohol"), rule_id="policy")
        loaded = build({"category": "restaurant", "amount": "80.00", "incurred_on": SATURDAY})
        top = ex.Engine([policy]).evaluate(loaded)[0]
        lines = ex.explain(top).splitlines()
        expected = ["policy", "weekend_restaurant_spend", "max_amount", "on_weekend"]
        self.assertEqual(len(lines), len(expected), "one line per violation in the tree")
        for line, rule_id in zip(lines, expected):
            self.assertIn(rule_id, line)
        depth = [indentation(line) for line in lines]
        self.assertTrue(depth[0] < depth[1] < depth[2] == depth[3], f"indentation={depth}")

    def test_empty_composites_are_rejected(self):
        for composite in (ex.AllOf, ex.AnyOf):
            with self.assertRaises(ValueError, msg=composite.__name__):
                composite()

    def test_composites_can_combine_trip_level_conditions(self):
        expensive_hotel_trip = ex.AllOf(
            ex.MaxTripTotal(money("1000.00")),
            ex.MaxPerCategoryPerTrip("hotel", money("400.00")),
            rule_id="expensive_hotel_trip",
        )
        loaded = build(
            {"trip_id": "t1", "category": "hotel", "amount": "500.00"},
            {"trip_id": "t1", "category": "flight", "amount": "700.00"},
            {"trip_id": "t2", "category": "hotel", "amount": "500.00"},
            {"trip_id": "t3", "category": "flight", "amount": "1500.00"},
        )
        found = ex.Engine([expensive_hotel_trip]).evaluate(loaded)
        self.assertEqual(
            [(v.rule_id, v.trip_id, v.expense_id) for v in found],
            [("expensive_hotel_trip", "t1", None)],
        )

        drinks_on_a_big_trip = ex.AllOf(
            ex.MaxTripTotal(money("1000.00")),
            ex.ForbiddenCategory("alcohol"),
            rule_id="drinks_on_a_big_trip",
        )
        loaded = build(
            {"trip_id": "t1", "category": "flight", "amount": "1200.00"},
            {"trip_id": "t1", "category": "alcohol", "amount": "20.00"},
            {"trip_id": "t2", "category": "alcohol", "amount": "20.00"},
        )
        found = keys(ex.Engine([drinks_on_a_big_trip]).evaluate(loaded))
        self.assertEqual(found, [("drinks_on_a_big_trip", "e2")])


if __name__ == "__main__":
    unittest.main()
