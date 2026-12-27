"""A small in-memory shop and the tools that open it to the agent."""
from __future__ import annotations

import json
import threading
from dataclasses import dataclass
from typing import Dict, Iterable

from .tools import Tool, ToolRegistry


class ShopError(Exception):
    """The shop cannot do what was asked; the text says why."""


@dataclass
class Order:
    order_id: str
    email: str
    item: str
    paid_cents: int
    shipment: str
    refunded_cents: int = 0


class Shop:
    """Orders by id.  Safe for use from several threads at once."""

    def __init__(self, orders: Iterable[Order]) -> None:
        self.orders: Dict[str, Order] = {order.order_id: order for order in orders}
        self._refund_lock = threading.Lock()

    def find_orders(self, email: str) -> str:
        """All orders placed with ``email``, as JSON."""
        found = [
            {"order_id": order.order_id, "item": order.item, "paid_cents": order.paid_cents}
            for order in self.orders.values()
            if order.email == email
        ]
        return json.dumps(found)

    def get_shipment(self, order_id: str) -> str:
        """Where the parcel of an order is."""
        return self._order(order_id).shipment

    def issue_refund(self, order_id: str, amount_cents: int, reason: str = "not given") -> str:
        """Pay money back, at most what is left of the price paid."""
        order = self._order(order_id)
        with self._refund_lock:  # two refunds of one order must not both see the same rest
            left = order.paid_cents - order.refunded_cents
            if not 0 < amount_cents <= left:
                raise ShopError(f"cannot refund {amount_cents} cents on {order_id}, {left} cents are left")
            order.refunded_cents += amount_cents
        return f"refunded {amount_cents} cents on {order_id} (reason: {reason})"

    def tools(self) -> ToolRegistry:
        """The shop as tools for an agent."""
        return ToolRegistry(
            [
                Tool("find_orders", "List the orders of a customer.", {"email": str}, self.find_orders),
                Tool("get_shipment", "Track the parcel of an order.", {"order_id": str}, self.get_shipment),
                Tool(
                    "issue_refund",
                    "Pay back all or part of the price of an order.",
                    {"order_id": str, "amount_cents": int, "reason": str},
                    self.issue_refund,
                    optional=frozenset({"reason"}),
                    needs_approval=True,
                ),
            ]
        )

    def _order(self, order_id: str) -> Order:
        if order_id not in self.orders:
            raise ShopError(f"there is no order {order_id}")
        return self.orders[order_id]


def sample_shop() -> Shop:
    """The orders used by the demo and the tests."""
    return Shop(
        [
            Order("A-17", "ana@example.com", "teapot", 4500, "in transit, due on 2 March"),
            Order("A-18", "ana@example.com", "two mugs", 2400, "delivered on 24 February"),
            Order("B-40", "ben@example.com", "desk lamp", 8900, "waiting for the courier"),
        ]
    )
