"""The agent: answers a customer by letting a language model call tools."""
from __future__ import annotations

import copy
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Callable, List, Optional

from .messages import TRIMMED, Message, ModelReply, Text, ToolResult, ToolUse, Usage, estimate_tokens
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
    """Runs conversations between customers, a language model and our tools.

    ``approve`` is asked before every call of a tool that needs approval; without it such
    calls are refused.  ``max_turns`` limits the model calls of one run and
    ``max_context_tokens`` the estimated size of one request.
    """

    def __init__(
        self,
        model,
        tools: ToolRegistry,
        system: str,
        *,
        max_turns: int = 8,
        approve: Optional[Callable[[ToolUse], bool]] = None,
        max_context_tokens: Optional[int] = None,
    ) -> None:
        self._model = model
        self._tools = tools
        self._system = system
        self._max_turns = max_turns
        self._approve = approve
        self._max_context_tokens = max_context_tokens

    def run(self, user_text: str) -> RunResult:
        """Answer ``user_text`` in a new conversation."""
        messages = [Message("user", [Text(user_text)])]
        usage = Usage()
        turns = 0
        text = ""
        while True:
            request = self._fit(messages)
            if request is None:
                stop = "context_limit"
                break
            reply = self._model.complete(self._system, request, self._tools.definitions())
            turns += 1
            usage += reply.usage
            messages.append(Message("assistant", reply.content))
            text = _text_of(reply)
            if reply.stop_reason != "tool_use":
                stop = reply.stop_reason
                break
            if turns == self._max_turns:
                stop = "max_turns"
                break
            messages.append(self._answer_calls(reply))
        return RunResult(text, stop, turns, usage.input_tokens, usage.output_tokens, messages)

    def _answer_calls(self, reply: ModelReply) -> Message:
        """Execute the tool calls of ``reply`` and return the message that answers them."""
        calls = [block for block in reply.content if isinstance(block, ToolUse)]
        refusals = [self._refusal(call) for call in calls]  # all approvals before the first start
        with ThreadPoolExecutor(max_workers=len(calls)) as pool:
            return Message("user", list(pool.map(self._answer, calls, refusals)))

    def _refusal(self, call: ToolUse) -> Optional[str]:
        """Why ``call`` must not run, or None if it may."""
        problem = self._tools.problem_with(call)
        if problem is None and self._tools.needs_approval(call):
            if self._approve is None or self._approve(call) is not True:
                problem = f"{call.name} did not run: it was not approved. Do not repeat the call."
        return problem

    def _answer(self, call: ToolUse, refusal: Optional[str]) -> ToolResult:
        if refusal is not None:
            return ToolResult(call.id, refusal, is_error=True)
        return self._tools.execute(call)

    def _fit(self, messages: List[Message]) -> Optional[List[Message]]:
        """The messages to send: all as they are, or a copy without the contents of old results.

        Returns None if even that is larger than the context budget.
        """
        budget = self._max_context_tokens
        if budget is None or estimate_tokens(messages) <= budget:
            return messages
        request = copy.deepcopy(messages)
        for message in request[:-1]:
            for block in message.content:
                if isinstance(block, ToolResult) and len(block.content) > len(TRIMMED):
                    block.content = TRIMMED
                    if estimate_tokens(request) <= budget:
                        return request
        return None


def _text_of(reply: ModelReply) -> str:
    """The text blocks of ``reply``, joined with newlines; empty if it has none."""
    return "\n".join(block.text for block in reply.content if isinstance(block, Text))
