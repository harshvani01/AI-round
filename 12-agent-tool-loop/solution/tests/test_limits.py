import unittest

from helpers import AgentTestCase, Lookup, answers, asks, call, cut_off, outline, start


class LimitTests(AgentTestCase):
    def setUp(self):
        self.lookup = Lookup()

    def never_done(self, replies):
        """A model that asks for one more lookup in every reply: k1, k2, k3, ..."""
        return [asks(call(f"c{n}", "lookup", key=f"k{n}")) for n in range(1, replies + 1)]

    def test_the_run_ends_at_max_turns_and_the_last_calls_are_not_executed(self):
        agent, model = start(self.never_done(replies=6), [self.lookup.tool()], max_turns=3)
        result = agent.run("Look up everything.")
        self.expect_end(result, "", "max_turns", turns=3)
        self.expect("model calls", len(model.requests), 3)
        self.expect("executed lookups", self.lookup.keys, ["k1", "k2"])
        self.expect("end of the conversation", outline(result.messages)[-1], "assistant: <c3>")

    def test_an_answer_or_a_cut_off_reply_on_the_last_allowed_call_is_not_a_max_turns_stop(self):
        both = asks(call("c1", "lookup", key="a"), call("c2", "lookup", key="b"))
        agent, _ = start([both, answers("Done.")], [self.lookup.tool()], max_turns=2)
        self.expect_end(agent.run("Look up a and b."), "Done.", "end_turn", turns=2)

        half = cut_off("Now c.", call("c3", "lookup", key=""))
        agent, _ = start([both, half], [self.lookup.tool()], max_turns=2)
        self.expect_end(agent.run("Look up a, b and c."), "Now c.", "max_tokens", turns=2)

    def test_the_default_limit_is_eight_model_calls(self):
        agent, _ = start(self.never_done(replies=20), [self.lookup.tool()])
        self.expect_end(agent.run("Look up everything."), "", "max_turns", turns=8)
        self.expect("number of executed lookups", len(self.lookup.keys), 7)

    def test_the_calls_of_a_cut_off_reply_are_not_executed(self):
        script = [cut_off(call("c1", "lookup", key="A-1")), answers("Done.")]
        agent, _ = start(script, [self.lookup.tool()])
        result = agent.run("Look up A-17.")
        self.expect_end(result, "", "max_tokens", turns=1)
        self.expect("executed lookups", self.lookup.keys, [])
        self.expect("end of the conversation", outline(result.messages)[-1], "assistant: <c1>")

    def test_a_cut_off_answer_is_returned_as_far_as_it_got(self):
        agent, _ = start([cut_off("Your teapot is")], [self.lookup.tool()])
        self.expect_end(agent.run("Where is my teapot?"), "Your teapot is", "max_tokens", turns=1)


if __name__ == "__main__":
    unittest.main()
