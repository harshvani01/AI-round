from __future__ import annotations

import random
import unittest

import expenses as ex
from helpers import ExpenseTestCase, build, cents_text, keys, money, row, split_cap


class TripRuleTests(ExpenseTestCase):
    def test_trip_total_over_the_cap_is_flagged_once_for_the_trip(self):
        engine = ex.Engine([ex.MaxTripTotal(money("2000.00"))])
        loaded = build(
            {"category": "flight", "amount": "900.00"},
            {"category": "hotel", "amount": "800.00"},
            {"category": "hotel", "amount": "400.00"},
        )
        found = engine.evaluate(loaded)
        self.assertEqual(len(found), 1)
        violation = found[0]
        self.assertEqual(
            (violation.rule_id, violation.expense_id, violation.trip_id),
            ("max_trip_total", None, "t1"),
        )
        self.assertIn("2100.00", violation.message)
        self.assertIn("2000.00", violation.message)

    def test_trip_total_exactly_at_the_cap_is_allowed(self):
        engine = ex.Engine([ex.MaxTripTotal(money("100.00"))])
        at_cap = build({"amount": "45.70"}, {"amount": "32.07"}, {"amount": "22.23"})
        self.assertEqual(engine.evaluate(at_cap), [], "45.70 + 32.07 + 22.23 is exactly 100.00")
        one_cent_over = build({"amount": "45.70"}, {"amount": "32.07"}, {"amount": "22.24"})
        self.assertEqual(len(engine.evaluate(one_cent_over)), 1)

    def test_each_trip_is_judged_separately(self):
        engine = ex.Engine([ex.MaxTripTotal(money("100.00"))])
        loaded = build(
            {"trip_id": "t1", "amount": "60.00"},
            {"trip_id": "t2", "amount": "90.00"},
            {"trip_id": "t1", "amount": "60.00"},
        )
        found = engine.evaluate(loaded)
        self.assertEqual([(v.trip_id, v.expense_id) for v in found], [("t1", None)])

    def test_category_cap_per_trip_ignores_other_categories_and_trips(self):
        engine = ex.Engine([ex.MaxPerCategoryPerTrip(" HOTEL", money("300.00"))])
        loaded = build(
            {"trip_id": "t1", "category": "hotel", "amount": "200.00"},
            {"trip_id": "t1", "category": "Hotel ", "amount": "150.00"},
            {"trip_id": "t1", "category": "flight", "amount": "900.00"},
            {"trip_id": "t2", "category": "hotel", "amount": "250.00"},
            {"trip_id": "t3", "category": "hotel", "amount": "150.00"},
            {"trip_id": "t3", "category": "hotel", "amount": "150.00"},
        )
        found = engine.evaluate(loaded)
        self.assertEqual(
            [(v.rule_id, v.trip_id, v.expense_id) for v in found],
            [("max_per_category_per_trip", "t1", None)],
        )
        self.assertIn("350.00", found[0].message)
        self.assertIn("300.00", found[0].message)

    def test_trip_rules_and_expense_rules_work_together(self):
        engine = ex.Engine([ex.MaxAmount(None, money("500.00")), ex.MaxTripTotal(money("1000.00"))])
        loaded = build(
            {"category": "flight", "amount": "600.00"},
            {"category": "hotel", "amount": "450.00"},
        )
        found = keys(engine.evaluate(loaded))
        self.assertEqual(found, [("max_amount", "e1"), ("max_trip_total", None)])

    def test_nothing_to_evaluate_means_no_violations(self):
        engine = ex.Engine([ex.MaxTripTotal(money("1.00")), ex.MaxAmount(None, money("1.00"))])
        self.assertEqual(engine.evaluate([]), [])
        self.assertEqual(ex.Engine([]).evaluate(build({"amount": "999.00"})), [])

    def test_trip_totals_match_an_integer_cents_oracle_on_random_trips(self):
        rng = random.Random(11)
        cap_cents = 15000
        engine = ex.Engine([ex.MaxTripTotal(money(cents_text(cap_cents)))])
        for round_number in range(40):
            rows, totals = [], {}
            for trip in ("t1", "t2", "t3"):
                parts = split_cap(rng, cap_cents, rng.randint(2, 6))
                if rng.random() < 0.4:
                    parts[0] += rng.choice((-1, 1))
                totals[trip] = sum(parts)
                for number, cents in enumerate(parts):
                    rows.append(
                        row(id=f"{trip}-{number}", trip_id=trip, amount=cents_text(cents))
                    )
            rng.shuffle(rows)
            got = sorted(v.trip_id for v in engine.evaluate(ex.load_expenses(rows)))
            want = sorted(trip for trip, total in totals.items() if total > cap_cents)
            self.assertEqual(got, want, f"round={round_number} totals={totals}")


if __name__ == "__main__":
    unittest.main()
