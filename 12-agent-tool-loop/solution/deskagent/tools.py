"""The tools a model may call, and the registry that looks them up and runs them."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable, Dict, FrozenSet, Iterable, List, Optional

from .messages import ToolResult, ToolUse


@dataclass(frozen=True)
class Tool:
    """A function the model may call.

    ``parameters`` maps each argument to its type, for example
    ``{"order_id": str, "amount_cents": int}``.  Arguments named in ``optional`` may be
    left out.  ``handler`` receives the arguments by name and returns text for the model.
    ``needs_approval`` marks a tool that must not run without the consent of a human.
    """

    name: str
    description: str
    parameters: Dict[str, type]
    handler: Callable[..., str]
    optional: FrozenSet[str] = frozenset()
    needs_approval: bool = False


class ToolRegistry:
    """The tools of one agent, by name."""

    def __init__(self, tools: Iterable[Tool]) -> None:
        self._tools: Dict[str, Tool] = {}
        for tool in tools:
            if tool.name in self._tools:
                raise ValueError(f"two tools are called {tool.name!r}")
            self._tools[tool.name] = tool

    def definitions(self) -> List[Dict[str, Any]]:
        """What the model is told about each tool.  Handlers stay on our side."""
        return [
            {
                "name": tool.name,
                "description": tool.description,
                "parameters": {name: kind.__name__ for name, kind in tool.parameters.items()},
                "optional": sorted(tool.optional),
            }
            for tool in self._tools.values()
        ]

    def problem_with(self, call: ToolUse) -> Optional[str]:
        """Why ``call`` cannot be executed the way the model wrote it, or None if it can."""
        tool = self._tools.get(call.name)
        if tool is None:
            return f"there is no tool {call.name!r}, the tools are: {', '.join(self._tools)}"
        problems = [
            f"argument {name!r} is missing"
            for name in tool.parameters
            if name not in call.input and name not in tool.optional
        ]
        for name, value in call.input.items():
            kind = tool.parameters.get(name)
            if kind is None:
                problems.append(f"argument {name!r} does not exist")
            elif type(value) is not kind:  # isinstance() would accept True for an int
                problems.append(f"argument {name!r} must be {kind.__name__}, not {type(value).__name__}")
        return f"{call.name}: {'; '.join(problems)}" if problems else None

    def needs_approval(self, call: ToolUse) -> bool:
        return self._tools[call.name].needs_approval

    def execute(self, call: ToolUse) -> ToolResult:
        """Run the tool that ``call`` names; an exception becomes an error result."""
        tool = self._tools[call.name]
        try:
            return ToolResult(call.id, tool.handler(**call.input))
        except Exception as exc:
            return ToolResult(call.id, f"{call.name} failed: {type(exc).__name__}: {exc}", is_error=True)
