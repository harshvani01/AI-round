"""Operators, lookups and constants inside {{ }} and {% %}."""
import unittest

from helpers import TemplateTestCase


class Product:
    def __init__(self, title):
        self.title = title


class ArithmeticTests(TemplateTestCase):
    def test_multiplication_comes_before_addition_unless_parentheses_say_otherwise(self):
        self.assertRenders("{{ 2 + 3 * 4 }} {{ 2 * 3 + 4 }} {{ 2 * (3 + 4) }}", "14 10 14")

    def test_sums_and_products_can_have_many_parts(self):
        self.assertRenders("{{ 1 + 2 + 3 + 4 }} {{ 2 * 3 * 4 }}", "10 24")

    def test_two_subtractions_take_both_amounts_off(self):
        self.assertRenders("{{ 10 - 3 - 2 }}", "5")

    def test_an_addition_after_a_subtraction_adds_to_the_difference(self):
        self.assertRenders("{{ 10 - 3 + 2 }}", "9")

    def test_two_divisions_divide_by_both_numbers(self):
        self.assertRenders("{{ 100 / 5 / 2 }}", "10.0")

    def test_a_remainder_after_a_multiplication_is_taken_from_the_product(self):
        self.assertRenders("{{ 7 * 5 % 4 }}", "3")

    def test_a_minus_sign_in_front_of_a_value_negates_it(self):
        self.assertRenders("{{ -3 + 5 }} {{ 5 - -3 }} {{ -balance }}", "2 8 -7", balance=7)


class ConditionTests(TemplateTestCase):
    def test_comparisons_come_before_not_then_and_then_or(self):
        self.assertRenders("{{ not 2 + 2 == 5 }} {{ not 'x' in letters }}", "True True", letters=["a", "b"])
        self.assertRenders("{{ true or false and false }}", "True")

    def test_the_right_side_of_and_is_not_evaluated_when_the_left_side_is_empty(self):
        self.assertRenders("{% if user and user.admin %}admin{% else %}guest{% endif %}", "guest", user=None)


class LookupTests(TemplateTestCase):
    def test_a_dot_reads_mapping_keys_and_object_attributes(self):
        order = {"product": Product("Lamp"), "items": 3}
        self.assertRenders("{{ order.items }} x {{ order.product.title }}", "3 x Lamp", order=order)

    def test_square_brackets_read_list_items_and_mapping_keys(self):
        self.assertRenders("{{ rows[1]['first name'] }}", "Ben", rows=[{}, {"first name": "Ben"}])


if __name__ == "__main__":
    unittest.main()
