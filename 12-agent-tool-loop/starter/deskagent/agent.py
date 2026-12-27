"""The agent: answers a customer by letting a language model call tools."""
from __future__ import annotations

from dataclasses import dataclass
from typing import List

from .messages import Message, ModelReply, Text, ToolUse, Usage
from .tools import ToolRegistry


@dataclass
class RunResult:
    """Outcome of one :meth:`Agent.run`.

    ``text`` is the text of the last reply and ``stop`` says why the run ended.  ``turns``
    counts the model calls, the token counts are totals over all of them, and ``messages``
    is the whole conversation including the last reply.
    """

    text: str
    stop: str
    turns: int
    input_tokens: int
    output_tokens: int
    messages: List[Message]


class Agent:
    """Runs conversations between customers, a language model and our tools."""

    def __init__(self, model, tools: ToolRegistry, system: str) -> None:
        self._model = model
        self._tools = tools
        self._system = system
        self._messages: List[Message] = []

    def run(self, user_text: str) -> RunResult:
        """Answer ``user_text`` in a new conversation."""
        self._messages.append(Message("user", [Text(user_text)]))
        usage = Usage()
        turns = 0
        while True:
            reply = self._model.complete(self._system, self._messages, self._tools.definitions())
            turns += 1
            usage += reply.usage
            self._messages.append(Message("assistant", reply.content))
            text = _text_of(reply)
            if text:
                break
            self._messages.append(self._answer_calls(reply))
        return RunResult(
            text, reply.stop_reason, turns, usage.input_tokens, usage.output_tokens, self._messages
        )

    def _answer_calls(self, reply: ModelReply) -> Message:
        """Execute the tool calls of ``reply`` and return the message that answers them."""
        call = next(block for block in reply.content if isinstance(block, ToolUse))
        return Message("user", [self._tools.execute(call)])


def _text_of(reply: ModelReply) -> str:
    """The text blocks of ``reply``, joined with newlines; empty if it has none."""
    return "\n".join(block.text for block in reply.content if isinstance(block, Text))
