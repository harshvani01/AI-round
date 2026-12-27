import copy
import unittest

from deskagent.messages import TRIMMED, ToolResult, estimate_tokens
from helpers import AgentTestCase, Lookup, answers, asks, call, outline, request, start

QUESTION = "What do a, b, c, d and e have in common?"
ENTRY = "data " * 80  # 400 characters, so about 100 tokens
C1, C2, C3, C4, C5 = [call(f"c{n}", "lookup", key=key) for n, key in enumerate("abcde", start=1)]
SCRIPT = [asks(C1, C2), asks("Two more.", C3, C4), asks(C5), answers("Nothing at all.")]


def find(key):
    """c1 gets a result that is shorter than ``TRIMMED``, c2 a longer error, c3 to c5 long entries."""
    if key == "a":
        return "no entry"
    if key == "b":
        raise LookupError("the archive sent an error page instead of an entry")
    return ENTRY


def results_in(messages):
    return [block for message in messages for block in message.content if isinstance(block, ToolResult)]


def replaced(messages):
    """Ids of the results whose content was replaced."""
    return [result.tool_use_id for result in results_in(messages) if result.content == TRIMMED]


def with_replaced(messages, *ids):
    """A copy of ``messages`` in which the content of the results ``ids`` is replaced."""
    messages = copy.deepcopy(messages)
    for result in results_in(messages):
        if result.tool_use_id in ids:
            result.content = TRIMMED
    return messages


class ContextBudgetTests(AgentTestCase):
    """The scripted model gets the limit of the agent too, so it refuses every request above the budget."""

    def setUp(self):
        result, _ = self.run_with(None)
        self.full = result.messages[:-1]  # request 4, the last one, when nothing is replaced

    def run_with(self, budget):
        agent, model = start(SCRIPT, [Lookup(find).tool()], budget, max_context_tokens=budget)
        return agent.run(QUESTION), model

    def expect_full(self, messages, wanted):
        """``messages``, taken from a result, must be the same as in a run without a budget."""
        self.expect("results without their content in result.messages", replaced(messages), [])
        self.expect("number of messages in the conversation", len(messages), len(wanted))
        self.assertTrue(outline(messages) == outline(wanted), "the budget changed result.messages")

    def test_a_request_that_just_fits_is_sent_unchanged(self):
        _, model = self.run_with(estimate_tokens(self.full))
        self.expect("replaced in request 4", replaced(request(model, 4)), [])
        self.assertTrue(outline(request(model, 4)) == outline(self.full), "request 4 fits, but was changed")

    def test_one_token_too_many_costs_only_the_content_of_the_oldest_long_result(self):
        _, model = self.run_with(estimate_tokens(self.full) - 1)
        self.expect("replaced in request 3", replaced(request(model, 3)), [])
        sent = request(model, 4)
        self.expect("replaced in request 4", replaced(sent), ["c2"])
        self.expect("errors in request 4", [r.tool_use_id for r in results_in(sent) if r.is_error], ["c2"])
        same = outline(sent) == outline(with_replaced(self.full, "c2"))
        self.assertTrue(same, "more than the content of c2 was changed in request 4")

    def test_results_are_replaced_one_at_a_time_until_the_request_fits(self):
        _, model = self.run_with(estimate_tokens(with_replaced(self.full, "c2", "c3")))
        self.expect("replaced in request 4", replaced(request(model, 4)), ["c2", "c3"])

    def test_the_result_of_the_run_keeps_the_full_contents(self):
        smallest = estimate_tokens(with_replaced(self.full[:5], "c2"))  # request 3 cannot be smaller
        result, model = self.run_with(smallest)
        self.expect_end(result, "Nothing at all.", "end_turn", turns=4)
        self.expect("replaced in request 4", replaced(request(model, 4)), ["c2", "c3", "c4"])
        self.expect_full(result.messages[:-1], self.full)

    def test_the_run_ends_when_replacing_all_older_results_is_not_enough(self):
        result, model = self.run_with(estimate_tokens(with_replaced(self.full[:5], "c2")) - 1)
        self.expect_end(result, "Two more.", "context_limit", turns=2)
        self.expect("input and output tokens", (result.input_tokens, result.output_tokens), (200, 40))
        self.expect("model calls", len(model.requests), 2)
        self.expect_full(result.messages, self.full[:5])

    def test_a_question_that_is_too_large_is_never_sent(self):
        result, model = self.run_with(estimate_tokens(self.full[:1]) - 1)
        self.expect_end(result, "", "context_limit", turns=0)
        self.expect("input and output tokens", (result.input_tokens, result.output_tokens), (0, 0))
        self.expect("model calls", len(model.requests), 0)
        self.expect_full(result.messages, self.full[:1])


if __name__ == "__main__":
    unittest.main()
