from __future__ import annotations

import unittest
from datetime import date
from decimal import Decimal

import expenses as ex
from helpers import (
    ExpenseTestCase,
    build,
    cents_text,
    expected_rule_ids,
    keys,
    money,
    one,
    random_policy_cases,
    row,
)

REQUIRED_FIELDS = ("id", "trip_id", "employee", "category", "amount", "incurred_on")


class LoaderTests(ExpenseTestCase):
    def test_loads_rows_into_expenses(self):
        fields = row(
            id="e7",
            trip_id="t9",
            employee="bo",
            category="hotel",
            amount="120.50",
            incurred_on="2026-01-05",
            description="two nights",
        )
        loaded = ex.load_expenses([fields])
        self.assertEqual(len(loaded), 1)
        expense = loaded[0]
        self.assertEqual((expense.id, expense.trip_id, expense.employee), ("e7", "t9", "bo"))
        self.assertEqual((expense.category, expense.description), ("hotel", "two nights"))
        self.assertEqual(expense.amount, Decimal("120.50"))
        self.assertEqual(expense.incurred_on, date(2026, 1, 5))

    def test_description_is_optional_and_text_fields_are_trimmed(self):
        expense = ex.load_expenses([row(id=" e1 ", trip_id=" t1 ", employee=" ana ")])[0]
        self.assertEqual(
            (expense.id, expense.trip_id, expense.employee, expense.description),
            ("e1", "t1", "ana", ""),
        )

    def test_rejects_missing_or_blank_fields_naming_row_and_field(self):
        for name in REQUIRED_FIELDS:
            absent = {key: value for key, value in row().items() if key != name}
            for bad in (absent, row(**{name: None}), row(**{name: "  "})):
                with self.assertRaises(ValueError, msg=f"field={name}") as caught:
                    ex.load_expenses([row(id="ok"), bad])
                self.assertIn("row 2", str(caught.exception))
                self.assertIn(name, str(caught.exception))

    def test_rejects_invalid_amounts(self):
        for bad in ("abc", "-5.00", "12.505", "nan", "inf", "1e3", "1,000.00", "$5"):
            with self.assertRaises(ValueError, msg=f"amount={bad!r}") as caught:
                ex.load_expenses([row(amount=bad)])
            self.assertIn("row 1", str(caught.exception))

    def test_rejects_invalid_dates(self):
        for bad in ("2026-13-01", "01/07/2026", "yesterday"):
            with self.assertRaises(ValueError, msg=f"incurred_on={bad!r}") as caught:
                ex.load_expenses([row(incurred_on=bad)])
            self.assertIn("row 1", str(caught.exception))

    def test_amounts_are_parsed_exactly(self):
        self.assertEqual(one(amount="33.33").amount, Decimal("33.33"))


class CheckExpenseTests(ExpenseTestCase):
    def test_clean_expense_has_no_violations(self):
        self.assertEqual(ex.check_expense(one(category="taxi", amount="12.50")), [])

    def test_restaurant_expense_over_the_limit_is_flagged(self):
        for amount in ("80.00", "75.01"):
            found = keys(ex.check_expense(one(category="restaurant", amount=amount)))
            self.assertEqual(found, [("restaurant_limit", "e1")], f"amount={amount}")

    def test_restaurant_expense_at_the_limit_is_allowed(self):
        found = keys(ex.check_expense(one(category="restaurant", amount="75.00")))
        self.assertEqual(found, [], "a restaurant expense of exactly 75.00 is within the limit")

    def test_alcohol_is_never_reimbursable(self):
        found = keys(ex.check_expense(one(category="alcohol", amount="5.00")))
        self.assertEqual(found, [("no_alcohol", "e1")])

    def test_single_expense_limit_applies_to_every_category(self):
        self.assertEqual(ex.check_expense(one(category="hotel", amount="500.00")), [])
        found = keys(ex.check_expense(one(category="hotel", amount="500.01")))
        self.assertEqual(found, [("single_expense_limit", "e1")])

    def test_one_expense_can_break_several_rules(self):
        found = keys(ex.check_expense(one(category="restaurant", amount="600.00")))
        self.assertEqual(found, [("restaurant_limit", "e1"), ("single_expense_limit", "e1")])

    def test_category_matching_ignores_case_and_whitespace(self):
        for spelling in ("Restaurant", "  restaurant ", "RESTAURANT"):
            found = keys(ex.check_expense(one(category=spelling, amount="80.00")))
            self.assertEqual(found, [("restaurant_limit", "e1")], f"category={spelling!r}")
        for spelling in ("Alcohol", " alcohol ", "ALCOHOL"):
            found = keys(ex.check_expense(one(category=spelling, amount="5.00")))
            self.assertEqual(found, [("no_alcohol", "e1")], f"category={spelling!r}")

    def test_check_expense_agrees_with_the_policy_on_random_expenses(self):
        for index, (category, spelling, cents) in enumerate(random_policy_cases(2026, 300)):
            expense = one(category=spelling, amount=cents_text(cents))
            got = sorted(violation.rule_id for violation in ex.check_expense(expense))
            self.assertEqual(
                got,
                expected_rule_ids(category, cents),
                f"case={index} category={spelling!r} amount={cents_text(cents)}",
            )


class SummaryTests(ExpenseTestCase):
    def test_summary_counts_and_totals(self):
        loaded = build(
            {"category": "taxi", "amount": "12.50"},
            {"category": "hotel", "amount": "7.25", "trip_id": "t2"},
            {"category": "taxi", "amount": "0.25"},
        )
        summary = ex.summarize(loaded, [ex.Violation("restaurant_limit", "e1", "too much")])
        self.assertEqual(summary["expense_count"], 3)
        self.assertEqual(summary["violation_count"], 1)
        self.assertEqual(summary["total"], Decimal("20.00"))
        self.assertEqual(summary["by_category"], {"taxi": Decimal("12.75"), "hotel": Decimal("7.25")})
        self.assertEqual(summary["by_trip"], {"t1": Decimal("12.75"), "t2": Decimal("7.25")})

    def test_summary_of_nothing_is_zero(self):
        summary = ex.summarize([], [])
        self.assertEqual(summary["expense_count"], 0)
        self.assertEqual(summary["total"], 0)
        self.assertEqual(summary["by_category"], {})
        self.assertEqual(summary["by_trip"], {})

    def test_summary_total_is_exact_to_the_cent(self):
        loaded = build({"amount": "0.10"}, {"amount": "0.20"})
        self.assertEqual(ex.summarize(loaded, [])["total"], Decimal("0.30"))

    def test_summary_groups_categories_case_insensitively(self):
        loaded = build(
            {"category": "Restaurant", "amount": "10.00"},
            {"category": "restaurant ", "amount": "10.00"},
            {"category": "RESTAURANT", "amount": "10.00"},
        )
        by_category = ex.summarize(loaded, [])["by_category"]
        self.assertEqual(by_category, {"restaurant": Decimal("30.00")})


class RuleEngineTests(ExpenseTestCase):
    def test_max_amount_flags_only_amounts_over_the_limit_in_its_category(self):
        engine = ex.Engine([ex.MaxAmount(" Restaurant", money("75.00"))])
        loaded = build(
            {"category": "restaurant", "amount": "75.00"},
            {"category": "restaurant", "amount": "75.01"},
            {"category": "taxi", "amount": "90.00"},
        )
        self.assertEqual(keys(engine.evaluate(loaded)), [("max_amount", "e2")])

    def test_max_amount_without_a_category_applies_to_everything(self):
        engine = ex.Engine([ex.MaxAmount(None, money("500.00"))])
        loaded = build(
            {"category": "hotel", "amount": "500.00"},
            {"category": "hotel", "amount": "500.01"},
            {"category": "flight", "amount": "900.00"},
        )
        found = keys(engine.evaluate(loaded))
        self.assertEqual(found, [("max_amount", "e2"), ("max_amount", "e3")])

    def test_forbidden_category_flags_every_expense_in_it(self):
        engine = ex.Engine([ex.ForbiddenCategory(" Alcohol ")])
        loaded = build(
            {"category": "alcohol", "amount": "5.00"},
            {"category": "ALCOHOL", "amount": "40.00"},
            {"category": "meals", "amount": "9.00"},
        )
        found = keys(engine.evaluate(loaded))
        self.assertEqual(found, [("forbidden_category", "e1"), ("forbidden_category", "e2")])

    def test_violations_carry_rule_id_expense_id_and_a_readable_message(self):
        rule = ex.MaxAmount("restaurant", money("75.00"), rule_id="restaurant_limit")
        found = ex.Engine([rule]).evaluate(build({"category": "restaurant", "amount": "80.00"}))
        self.assertEqual(len(found), 1)
        self.assertEqual((found[0].rule_id, found[0].expense_id), ("restaurant_limit", "e1"))
        self.assertIn("80.00", found[0].message)
        self.assertIn("75.00", found[0].message)

    def test_engine_agrees_with_the_policy_on_random_expenses(self):
        engine = ex.Engine(
            [
                ex.MaxAmount("restaurant", money("75.00"), rule_id="restaurant_limit"),
                ex.ForbiddenCategory("alcohol", rule_id="no_alcohol"),
                ex.MaxAmount(None, money("500.00"), rule_id="single_expense_limit"),
            ]
        )
        rows, want = [], []
        for index, (category, spelling, cents) in enumerate(random_policy_cases(7, 300)):
            rows.append(row(id=f"x{index}", category=spelling, amount=cents_text(cents)))
            want.extend((rule_id, f"x{index}") for rule_id in expected_rule_ids(category, cents))
        want.sort()
        got = keys(engine.evaluate(ex.load_expenses(rows)))
        self.assertEqual(len(got), len(want), "number of violations")
        for position, (found, expected) in enumerate(zip(got, want)):
            self.assertEqual(found, expected, f"position={position}")


if __name__ == "__main__":
    unittest.main()
