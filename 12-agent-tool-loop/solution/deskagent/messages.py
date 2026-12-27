"""Data classes for the conversation between the agent and the language model."""
from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any, Dict, List, Sequence, Union

# Sent instead of the content of an old tool result when a request has to shrink.
TRIMMED = "[result removed to save space]"


@dataclass
class Text:
    """Something the customer or the model wrote."""

    text: str


@dataclass
class ToolUse:
    """The model asks for one tool call.  ``id`` is unique within a conversation."""

    id: str
    name: str
    input: Dict[str, Any]


@dataclass
class ToolResult:
    """The answer to the tool call ``tool_use_id``, written for the model to read."""

    tool_use_id: str
    content: str
    is_error: bool = False


Block = Union[Text, ToolUse, ToolResult]


@dataclass
class Message:
    """One entry of a conversation; ``role`` is ``"user"`` or ``"assistant"``."""

    role: str
    content: List[Block]


@dataclass(frozen=True)
class Usage:
    """Tokens billed for model calls.  Each call is billed in full, history included."""

    input_tokens: int = 0
    output_tokens: int = 0

    def __add__(self, other: Usage) -> Usage:
        return Usage(self.input_tokens + other.input_tokens, self.output_tokens + other.output_tokens)


@dataclass
class ModelReply:
    """What the model returns for one request.

    ``stop_reason`` is ``"tool_use"`` if the reply contains tool calls, ``"end_turn"`` if
    it contains none, and ``"max_tokens"`` if it was cut off at the output limit.
    """

    content: List[Block]
    stop_reason: str
    usage: Usage = Usage()


def estimate_tokens(messages: Sequence[Message]) -> int:
    """Rough size of ``messages``: four tokens per block plus one per four characters."""
    total = 0
    for message in messages:
        for block in message.content:
            if isinstance(block, Text):
                size = len(block.text)
            elif isinstance(block, ToolUse):
                size = len(block.name) + len(json.dumps(block.input))
            else:
                size = len(block.content)
            total += 4 + size // 4
    return total
