import unittest

from deskagent.fake_model import BadRequest, ContextTooLong, ScriptedModel
from deskagent.messages import Message, Text, ToolResult
from helpers import SYSTEM, AgentTestCase, answers, asks, call, outline

QUESTION = Message("user", [Text("Where are my parcels?")])
TWO_CALLS = Message("assistant", [call("c1", "track", order_id="A-17"), call("c2", "track", order_id="A-18")])


class ScriptedModelTests(AgentTestCase):
    """The rules every request has to follow, whatever the agent does."""

    def complaint_about(self, *messages):
        with self.assertRaises(BadRequest) as caught:
            ScriptedModel([answers("fine")]).complete(SYSTEM, messages, [])
        return str(caught.exception)

    def test_replies_come_back_in_the_order_of_the_script(self):
        model = ScriptedModel([answers("one"), answers("two")])
        replies = [model.complete(SYSTEM, [QUESTION], []) for _ in range(2)]
        self.expect("replies", [reply.content for reply in replies], [[Text("one")], [Text("two")]])

    def test_every_tool_call_needs_a_result_in_the_next_message(self):
        complaint = self.complaint_about(QUESTION, TWO_CALLS, Message("user", [ToolResult("c1", "here")]))
        self.expect("complaint", complaint, "messages[2]: tool_use 'c2' has no tool_result")

    def test_a_tool_call_cannot_be_answered_twice(self):
        twice = [ToolResult("c1", "here"), ToolResult("c2", "there"), ToolResult("c1", "gone")]
        complaint = self.complaint_about(QUESTION, TWO_CALLS, Message("user", twice))
        self.expect("complaint", complaint, "messages[2]: tool_result 'c1' answers no open tool_use")

    def test_a_result_must_belong_to_a_call_of_the_message_before(self):
        complaint = self.complaint_about(Message("user", [ToolResult("c9", "here")]))
        self.expect("complaint", complaint, "messages[0]: tool_result 'c9' answers no open tool_use")

    def test_two_user_messages_in_a_row_are_refused(self):
        complaint = self.complaint_about(QUESTION, QUESTION)
        self.expect("complaint", complaint, "messages[1]: role is 'user', expected 'assistant'")

    def test_a_request_above_the_context_limit_is_refused(self):
        model = ScriptedModel([answers("fine")], context_limit=100)
        with self.assertRaises(ContextTooLong):
            model.complete(SYSTEM, [Message("user", [Text("very " * 100 + "long")])], [])

    def test_requests_are_recorded_as_copies(self):
        model = ScriptedModel([asks(call("c1", "track", order_id="A-17"))])
        messages = [Message("user", [Text("Hello")])]
        model.complete(SYSTEM, messages, [])
        messages[0].content.append(Text("and goodbye"))
        self.expect("recorded request", outline(model.requests[0].messages), ["user: Hello"])


if __name__ == "__main__":
    unittest.main()
