"""A scripted stand-in for a hosted language model.

It replays prepared replies and checks every request the way a real chat API does, so a
conversation that a real model would refuse is refused here as well.
"""
from __future__ import annotations

import copy
from dataclasses import dataclass
from typing import Any, Dict, Iterable, List, Optional, Sequence

from .messages import Message, ModelReply, ToolResult, ToolUse, estimate_tokens


class BadRequest(Exception):
    """The request breaks the rules of the API; sending it again cannot help."""


class ContextTooLong(BadRequest):
    """The conversation does not fit into the context window of the model."""


@dataclass
class Request:
    """One recorded call of :meth:`ScriptedModel.complete`."""

    system: str
    messages: List[Message]
    tools: List[Dict[str, Any]]


class ScriptedModel:
    """Returns ``replies`` one after the other and records every request."""

    def __init__(self, replies: Iterable[ModelReply], context_limit: Optional[int] = None) -> None:
        self._replies = list(replies)
        for reply in self._replies:
            _check_reply(reply)
        self._served = 0
        self._context_limit = context_limit
        self.requests: List[Request] = []

    def complete(
        self, system: str, messages: Sequence[Message], tools: Sequence[Dict[str, Any]]
    ) -> ModelReply:
        """Check and record the request, then return the next reply of the script."""
        self.requests.append(copy.deepcopy(Request(system, list(messages), list(tools))))
        check_conversation(messages)
        size = estimate_tokens(messages)
        if self._context_limit is not None and size > self._context_limit:
            raise ContextTooLong(f"the request has {size} tokens, the limit is {self._context_limit}")
        if self._served == len(self._replies):
            raise AssertionError(f"model called again after all {self._served} scripted replies")
        self._served += 1
        return copy.deepcopy(self._replies[self._served - 1])


def check_conversation(messages: Sequence[Message]) -> None:
    """Raise :class:`BadRequest` unless a chat API would accept ``messages``."""
    open_calls: List[str] = []
    for i, message in enumerate(messages):
        problem = _problem_in(message, "assistant" if i % 2 else "user", open_calls)
        if problem:
            raise BadRequest(f"messages[{i}]: {problem}")
        open_calls = [block.id for block in message.content if isinstance(block, ToolUse)]
    if not messages or messages[-1].role != "user":
        raise BadRequest("the last message must come from the user")


def _problem_in(message: Message, expected_role: str, open_calls: List[str]) -> Optional[str]:
    """What an API would complain about; ``open_calls`` are the calls of the message before."""
    if message.role != expected_role:
        return f"role is {message.role!r}, expected {expected_role!r}"
    if not message.content:
        return "content is empty"
    unanswered = list(open_calls)
    for block in message.content:
        if isinstance(block, ToolResult):
            if block.tool_use_id not in unanswered:
                return f"tool_result {block.tool_use_id!r} answers no open tool_use"
            if not isinstance(block.content, str):
                return f"content of tool_result {block.tool_use_id!r} is not a string"
            unanswered.remove(block.tool_use_id)
    return f"tool_use {unanswered[0]!r} has no tool_result" if unanswered else None


def _check_reply(reply: ModelReply) -> None:
    has_calls = any(isinstance(block, ToolUse) for block in reply.content)
    allowed = ("tool_use", "max_tokens") if has_calls else ("end_turn", "max_tokens")
    if not reply.content or reply.stop_reason not in allowed:
        raise ValueError(f"no model sends this reply: {reply}")
