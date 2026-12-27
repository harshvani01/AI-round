import json
import unittest

from deskagent.shop import ShopError, sample_shop
from deskagent.tools import ToolRegistry
from helpers import AgentTestCase, Lookup


class ShopTests(AgentTestCase):
    def setUp(self):
        self.shop = sample_shop()

    def test_find_orders_lists_only_the_orders_of_that_customer(self):
        found = json.loads(self.shop.find_orders("ana@example.com"))
        self.expect("orders of ana", [order["order_id"] for order in found], ["A-17", "A-18"])

    def test_an_order_that_does_not_exist_is_an_error(self):
        with self.assertRaisesRegex(ShopError, "there is no order A-99"):
            self.shop.get_shipment("A-99")

    def test_refunds_never_add_up_to_more_than_the_price_paid(self):
        self.shop.issue_refund("A-17", 4000)
        with self.assertRaisesRegex(ShopError, "500 cents are left"):
            self.shop.issue_refund("A-17", 501)
        self.shop.issue_refund("A-17", 500)
        self.expect("refunded cents", self.shop.orders["A-17"].refunded_cents, 4500)

    def test_the_model_learns_the_arguments_of_a_tool_and_which_are_optional(self):
        refund = self.shop.tools().definitions()[-1]
        self.expect("name", refund["name"], "issue_refund")
        parameters = {"order_id": "str", "amount_cents": "int", "reason": "str"}
        self.expect("parameters", refund["parameters"], parameters)
        self.expect("optional", refund["optional"], ["reason"])

    def test_two_tools_cannot_share_a_name(self):
        with self.assertRaises(ValueError):
            ToolRegistry([Lookup().tool(), Lookup().tool()])


if __name__ == "__main__":
    unittest.main()
