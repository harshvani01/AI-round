import unittest

from deskagent.fake_model import ContextTooLong
from deskagent.shop import sample_shop
from deskagent.tools import Tool
from helpers import AgentTestCase, Lookup, answers, asks, call, outline, request, results, start


class ToolFailureTests(AgentTestCase):
    """A tool call that cannot be carried out is news for the model, not the end of the run."""

    def setUp(self):
        self.tools = sample_shop().tools()

    def result_of(self, tool_call, tools=None):
        """What the model gets back for ``tool_call``, after checking that the run went on."""
        agent, model = start([asks(tool_call), answers("Sorry about that.")], tools or self.tools)
        self.expect("text", agent.run("Please help me.").text, "Sorry about that.")
        return results(model, 2)[0]

    def test_an_unknown_tool_is_reported_with_the_tools_that_exist(self):
        result = self.result_of(call("c1", "cancel_order", order_id="A-17"))
        self.expect_error(result, "cancel_order", "find_orders", "get_shipment", "issue_refund")

    def test_a_missing_argument_is_reported_by_name(self):
        self.expect_error(self.result_of(call("c1", "get_shipment")), "order_id")

    def test_an_unexpected_argument_is_reported_by_name(self):
        result = self.result_of(call("c1", "get_shipment", order_id="A-17", carrier="post"))
        self.expect_error(result, "carrier")

    def test_an_argument_of_another_type_is_reported_by_name(self):
        self.expect_error(self.result_of(call("c1", "find_orders", email=17)), "email")
        with_optional = call("c1", "issue_refund", order_id="A-17", amount_cents=1500, reason=7)
        self.expect_error(self.result_of(with_optional), "reason")

    def test_true_does_not_pass_for_an_integer(self):
        reserved = []

        def reserve(quantity):
            reserved.append(quantity)
            return f"reserved {quantity} items"

        tool = Tool("reserve", "Reserve items.", {"quantity": int}, reserve)
        self.expect_error(self.result_of(call("c1", "reserve", quantity=True), [tool]), "quantity")
        self.expect("reserved quantities", reserved, [])

    def test_an_optional_argument_may_be_left_out(self):
        tool = Tool(
            "search",
            "Search the catalogue.",
            {"word": str, "limit": int},
            lambda word, limit=3: f"{limit} hits for {word}",
            optional=frozenset({"limit"}),
        )
        result = self.result_of(call("c1", "search", word="mug"), [tool])
        self.expect("result", result.content, "3 hits for mug")

    def test_an_exception_in_a_handler_is_reported_and_the_call_is_not_repeated(self):
        def time_out(key):
            raise TimeoutError("no answer from the warehouse")

        lookup = Lookup(time_out)
        result = self.result_of(call("c1", "lookup", key="a"), [lookup.tool()])
        self.expect_error(result, "no answer from the warehouse")
        self.expect("executed lookups", lookup.keys, ["a"])

    def test_one_failing_call_leaves_the_results_of_the_others_alone(self):
        script = [
            asks(
                call("c1", "get_shipment", order_id="A-18"),
                call("c2", "get_shipment", order_id="A-99"),
                call("c3", "get_shipment", order_id="B-40"),
            ),
            answers("I cannot find A-99."),
        ]
        agent, model = start(script, self.tools)
        agent.run("Where are A-18, A-99 and B-40?")
        self.expect(
            "last message of request 2",
            outline(request(model, 2)[-1:]),
            ["user: c1=delivered on 24 February c2=error c3=waiting for the courier"],
        )

    def test_a_keyboard_interrupt_is_not_a_tool_failure(self):
        def interrupt(key):
            raise KeyboardInterrupt

        agent, _ = start([asks(call("c1", "lookup", key="a")), answers("Done.")], [Lookup(interrupt).tool()])
        with self.assertRaises(KeyboardInterrupt):
            agent.run("Look up a.")

    def test_an_error_raised_by_the_model_leaves_the_run(self):
        agent, _ = start([answers("Done.")], self.tools, context_limit=100)
        with self.assertRaises(ContextTooLong):
            agent.run("a very long complaint " * 50)


if __name__ == "__main__":
    unittest.main()
