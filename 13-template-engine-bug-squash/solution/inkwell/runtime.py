"""State that lives only while a template is being rendered."""
from __future__ import annotations

from contextlib import contextmanager
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Callable, Dict, Iterator, Mapping

from .errors import TemplateRuntimeError, UndefinedError
from .filters import escape

if TYPE_CHECKING:
    from .environment import Environment

MAX_INCLUDE_DEPTH = 20


class Scope:
    """The variables a template can see, in one flat namespace.

    A loop has no namespace of its own: what ``{% set %}`` assigns in its body is still
    there afterwards. Only the names bound with ``local`` are temporary.
    """

    def __init__(self, variables: Mapping[str, Any]) -> None:
        self._variables: Dict[str, Any] = dict(variables)

    def lookup(self, name: str) -> Any:
        if name not in self._variables:
            raise UndefinedError(f"'{name}' is not defined")
        return self._variables[name]

    def assign(self, name: str, value: Any) -> None:
        self._variables[name] = value

    def copy(self) -> Scope:
        return Scope(self._variables)

    @contextmanager
    def local(self, bindings: Mapping[str, Any]) -> Iterator[None]:
        """Bind names for one ``with`` block; after it they mean what they meant before."""
        hidden = {name: self._variables[name] for name in bindings if name in self._variables}
        self._variables.update(bindings)
        try:
            yield
        finally:
            for name in bindings:
                self._variables.pop(name, None)
            self._variables.update(hidden)


@dataclass(frozen=True)
class LoopState:
    """The ``loop`` variable of one round of a ``{% for %}`` loop."""

    index: int
    length: int

    @property
    def first(self) -> bool:
        return self.index == 1

    @property
    def last(self) -> bool:
        return self.index == self.length


class RenderContext:
    """What the nodes need to know during one call of ``Template.render``."""

    def __init__(self, environment: Environment, template: str, scope: Scope, depth: int = 0) -> None:
        self.environment = environment
        self.template = template
        self.scope = scope
        self.depth = depth
        self.turns: Dict[object, int] = {}  # how often this render has reached each cycle tag

    @property
    def filters(self) -> Mapping[str, Callable[..., Any]]:
        return self.environment.filters

    def to_text(self, value: Any) -> str:
        """The text that ``{{ value }}`` prints."""
        if value is None:
            return ""
        return escape(value) if self.environment.autoescape else str(value)

    def nested(self, template: str) -> RenderContext:
        """The context for an included template, which works on a copy of the variables."""
        if self.depth == MAX_INCLUDE_DEPTH:
            raise TemplateRuntimeError(f"more than {MAX_INCLUDE_DEPTH} nested includes")
        child = RenderContext(self.environment, template, self.scope.copy(), self.depth + 1)
        child.turns = self.turns
        return child
