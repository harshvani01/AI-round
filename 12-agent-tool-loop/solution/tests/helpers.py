"""Short ways to write a script for the model and to read what the agent sent to it."""
from __future__ import annotations

import unittest
from typing import Any, Callable, Iterable, List, Optional, Sequence, Tuple, Union

from deskagent.agent import Agent, RunResult
from deskagent.fake_model import ScriptedModel
from deskagent.messages import Block, Message, ModelReply, Text, ToolResult, ToolUse, Usage
from deskagent.tools import Tool, ToolRegistry

SYSTEM = "You are the support desk of a small shop."


def call(call_id: str, tool_name: str, **arguments: Any) -> ToolUse:
    """One tool call, as the model would write it."""
    return ToolUse(call_id, tool_name, arguments)


def asks(*blocks: Union[str, Block], usage: Usage = Usage(100, 20)) -> ModelReply:
    """A complete reply with at least one tool call; plain strings become text blocks."""
    return ModelReply(_blocks(blocks), "tool_use", usage)


def answers(*texts: str, usage: Usage = Usage(100, 20)) -> ModelReply:
    """A complete reply without tool calls."""
    return ModelReply(_blocks(texts), "end_turn", usage)


def cut_off(*blocks: Union[str, Block]) -> ModelReply:
    """A reply that ran into the output limit of the model."""
    return ModelReply(_blocks(blocks), "max_tokens", Usage(100, 20))


def _blocks(items: Iterable[Union[str, Block]]) -> List[Block]:
    return [Text(item) if isinstance(item, str) else item for item in items]


def value_of(key: str) -> str:
    return f"value of {key}"


class Lookup:
    """Handler of a harmless tool ``lookup(key)`` that remembers the keys it was given."""

    def __init__(self, find: Callable[[str], str] = value_of) -> None:
        self.keys: List[str] = []
        self._find = find

    def __call__(self, key: str) -> str:
        self.keys.append(key)
        return self._find(key)

    def tool(self) -> Tool:
        return Tool("lookup", "Look up a key.", {"key": str}, self)


def start(
    replies: Iterable[ModelReply],
    tools: Union[ToolRegistry, Sequence[Tool]] = (),
    context_limit: Optional[int] = None,
    **options: Any,
) -> Tuple[Agent, ScriptedModel]:
    """An agent and its scripted model; ``options`` go to ``Agent`` as keyword arguments."""
    registry = tools if isinstance(tools, ToolRegistry) else ToolRegistry(tools)
    model = ScriptedModel(replies, context_limit)
    return Agent(model, registry, SYSTEM, **options), model


def request(model: ScriptedModel, number: int) -> List[Message]:
    """The messages of request ``number``; the first request is number 1."""
    if len(model.requests) < number:
        raise AssertionError(f"request {number} was never sent, the run ended after {len(model.requests)}")
    return model.requests[number - 1].messages


def results(model: ScriptedModel, number: int) -> List[ToolResult]:
    """The tool results in the last message of request ``number``."""
    return [block for block in request(model, number)[-1].content if isinstance(block, ToolResult)]


def outline(messages: Iterable[Message]) -> List[str]:
    """One short line per message: ``user: hello``, ``assistant: <c1>``, ``user: c1=found``."""
    return [f"{message.role}: {' '.join(map(_brief, message.content))}" for message in messages]


def _brief(block: Block) -> str:
    if isinstance(block, Text):
        return block.text
    if isinstance(block, ToolUse):
        return f"<{block.id}>"
    return f"{block.tool_use_id}={'error' if block.is_error else block.content}"


class AgentTestCase(unittest.TestCase):
    longMessage = False  # a message given to an assertion replaces the default text

    def expect(self, what: str, actual: Any, wanted: Any) -> None:
        """Like ``assertEqual``, but a mismatch is reported in one line."""
        if actual != wanted:
            self.fail(f"{what}: got {actual!r}, expected {wanted!r}")

    def expect_end(self, result: RunResult, text: str, stop: str, turns: int) -> None:
        """How the run ended: the text and the stop reason, after how many model calls."""
        self.expect("text, stop, turns", (result.text, result.stop, result.turns), (text, stop, turns))

    def expect_error(self, result: ToolResult, *words: str) -> None:
        """``result`` must be an error result that contains all ``words``."""
        self.assertTrue(result.is_error, f"expected an is_error result, got {result.content!r}")
        for word in words:
            self.assertIn(word, result.content)
