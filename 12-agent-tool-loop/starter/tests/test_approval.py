import unittest

from deskagent.shop import sample_shop
from helpers import AgentTestCase, answers, asks, call, cut_off, results, start


class ApprovalTests(AgentTestCase):
    """``issue_refund`` needs approval; the other tools of the shop do not."""

    def setUp(self):
        self.shop = sample_shop()
        self.refund = call("c1", "issue_refund", order_id="A-17", amount_cents=1500)

    def refunded(self):
        return self.shop.orders["A-17"].refunded_cents

    def test_a_refund_is_paid_after_the_approver_says_yes(self):
        asked = []

        def approve(tool_use):
            asked.append(tool_use)
            return True

        agent, model = start([asks(self.refund), answers("Paid back.")], self.shop.tools(), approve=approve)
        agent.run("The spout of my teapot is chipped, I would like 15 euros back.")
        self.expect("calls shown to the approver", asked, [self.refund])
        self.expect("refunded cents", self.refunded(), 1500)
        self.assertFalse(results(model, 2)[0].is_error, "the refund was paid, but reported as an error")

    def test_a_no_is_reported_to_the_model_and_the_run_goes_on(self):
        script = [asks(self.refund), answers("A colleague will call you.")]
        agent, model = start(script, self.shop.tools(), approve=lambda tool_use: False)
        self.expect("text", agent.run("I would like 15 euros back.").text, "A colleague will call you.")
        self.expect("refunded cents", self.refunded(), 0)
        self.expect_error(results(model, 2)[0], "issue_refund")

    def test_without_an_approver_a_refund_is_never_paid(self):
        agent, model = start([asks(self.refund), answers("A colleague will call you.")], self.shop.tools())
        self.expect("text", agent.run("I would like 15 euros back.").text, "A colleague will call you.")
        self.expect("refunded cents", self.refunded(), 0)
        self.expect_error(results(model, 2)[0], "issue_refund")

    def test_only_risky_calls_that_can_run_are_shown_to_the_approver(self):
        asked = []

        def approve(tool_use):
            asked.append(tool_use.id)
            return True

        script = [
            asks(call("c1", "get_shipment", order_id="A-17")),  # harmless
            asks(call("c2", "issue_refund", order_id="A-17")),  # the amount is missing
            asks(call("c3", "issue_refund", order_id="A-17", amount_cents=1500)),
            cut_off(call("c4", "issue_refund", order_id="A-17", amount_cents=15)),
        ]
        agent, _ = start(script, self.shop.tools(), approve=approve)
        agent.run("Where is my teapot? I would like 15 euros back.")
        self.expect("calls shown to the approver", asked, ["c3"])

        asked.clear()
        agent, _ = start(script, self.shop.tools(), approve=approve, max_turns=3)
        agent.run("Where is my teapot? I would like 15 euros back.")
        self.expect("calls shown to the approver if c3 comes with the last allowed reply", asked, [])


if __name__ == "__main__":
    unittest.main()
