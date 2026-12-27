import unittest

from deskagent.fake_model import ContextTooLong
from deskagent.messages import ToolResult, Usage
from deskagent.shop import sample_shop
from helpers import SYSTEM, AgentTestCase, Lookup, answers, asks, call, outline, request, results, start


class AgentLoopTests(AgentTestCase):
    def setUp(self):
        self.tools = sample_shop().tools()
        self.track = asks(call("c1", "get_shipment", order_id="A-17"))

    def test_a_reply_without_tool_calls_is_the_answer(self):
        agent, _ = start([answers("We open at nine.")], self.tools)
        self.expect_end(agent.run("When do you open?"), "We open at nine.", "end_turn", turns=1)

    def test_several_text_blocks_are_joined_with_newlines(self):
        agent, _ = start([answers("We open at nine.", "On Sunday at ten.")], self.tools)
        self.expect("text", agent.run("When do you open?").text, "We open at nine.\nOn Sunday at ten.")

    def test_a_single_lookup_is_executed_and_its_result_goes_back_to_the_model(self):
        agent, model = start([self.track, answers("On its way.")], self.tools)
        self.expect_end(agent.run("Where is A-17?"), "On its way.", "end_turn", turns=2)
        self.expect("results", results(model, 2), [ToolResult("c1", "in transit, due on 2 March")])

    def test_lookups_can_follow_each_other_over_several_model_calls(self):
        lookup = Lookup()
        script = [asks(call("c1", "lookup", key="a")), asks(call("c2", "lookup", key="b")), answers("Done.")]
        agent, _ = start(script, [lookup.tool()])
        self.expect_end(agent.run("Look up a, then b."), "Done.", "end_turn", turns=3)
        self.expect("executed lookups", lookup.keys, ["a", "b"])

    def test_the_result_holds_the_whole_conversation_in_order(self):
        agent, _ = start([self.track, answers("On its way.")], self.tools)
        self.expect(
            "conversation",
            outline(agent.run("Where is A-17?").messages),
            [
                "user: Where is A-17?",
                "assistant: <c1>",
                "user: c1=in transit, due on 2 March",
                "assistant: On its way.",
            ],
        )

    def test_the_system_prompt_and_the_tools_go_with_every_request(self):
        agent, model = start([self.track, answers("On its way.")], self.tools)
        agent.run("Where is A-17?")
        self.expect("system prompts", [sent.system for sent in model.requests], [SYSTEM, SYSTEM])
        complete = [sent.tools == self.tools.definitions() for sent in model.requests]
        self.expect("requests with all tool definitions", complete, [True, True])

    def test_every_call_of_a_reply_gets_a_result_in_the_order_of_the_calls(self):
        both = asks(call("c1", "get_shipment", order_id="A-18"), call("c2", "get_shipment", order_id="B-40"))
        agent, model = start([both, answers("One arrived, one waits.")], self.tools)
        agent.run("Where are A-18 and B-40?")
        self.expect(
            "last message of request 2",
            outline(request(model, 2)[-1:]),
            ["user: c1=delivered on 24 February c2=waiting for the courier"],
        )

    def test_text_next_to_a_tool_call_is_not_the_answer_yet(self):
        script = [asks("Let me check.", call("c1", "get_shipment", order_id="A-17")), answers("On its way.")]
        agent, _ = start(script, self.tools)
        self.expect_end(agent.run("Where is A-17?"), "On its way.", "end_turn", turns=2)

    def test_the_model_sees_its_own_text_and_calls_again(self):
        lookup = Lookup(str.upper)
        both = asks("I will look up both.", call("c1", "lookup", key="a"), call("c2", "lookup", key="b"))
        agent, model = start([both, answers("Done.")], [lookup.tool()])
        agent.run("Look up a and b.")
        self.expect(
            "request 2",
            outline(request(model, 2)),
            ["user: Look up a and b.", "assistant: I will look up both. <c1> <c2>", "user: c1=A c2=B"],
        )

    def test_every_run_starts_a_new_conversation(self):
        agent, model = start([answers("It is in transit."), answers("We open at nine.")], self.tools)
        agent.run("Where is A-17?")
        agent.run("When do you open?")
        self.expect("request of the second run", outline(request(model, 2)), ["user: When do you open?"])

    def test_a_result_is_not_changed_by_a_later_run(self):
        agent, _ = start([answers("It is in transit."), answers("We open at nine.")], self.tools)
        first = agent.run("Where is A-17?")
        agent.run("When do you open?")
        self.expect(
            "conversation of the first run",
            outline(first.messages),
            ["user: Where is A-17?", "assistant: It is in transit."],
        )

    def test_an_agent_can_be_used_again_after_a_run_that_failed(self):
        agent, _ = start([answers("We open at nine.")], self.tools, context_limit=100)
        with self.assertRaises(ContextTooLong):
            agent.run("a very long complaint " * 50)
        self.expect("text", agent.run("When do you open?").text, "We open at nine.")

    def test_tokens_are_added_up_over_all_model_calls(self):
        script = [
            asks(call("c1", "lookup", key="a"), call("c2", "lookup", key="b"), usage=Usage(120, 30)),
            asks(call("c3", "lookup", key="c"), usage=Usage(260, 20)),
            answers("Done.", usage=Usage(300, 40)),
        ]
        agent, _ = start(script, [Lookup().tool()])
        result = agent.run("Look up a, b and c.")
        self.expect("input and output tokens", (result.input_tokens, result.output_tokens), (680, 90))


if __name__ == "__main__":
    unittest.main()
