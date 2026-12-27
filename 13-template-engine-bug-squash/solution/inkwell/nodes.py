"""The node tree of a parsed template. One tree serves every render of that template."""
from __future__ import annotations

from dataclasses import dataclass
from typing import List, Sequence

from .errors import TemplateError, TemplateRuntimeError
from .expressions import Expression
from .runtime import LoopState, RenderContext


@dataclass(eq=False)
class Node:
    """One piece of a template; ``line`` is the line it starts on."""

    line: int

    def render(self, context: RenderContext, out: List[str]) -> None:
        """Append the text of this node to ``out``."""
        raise NotImplementedError


def render_all(nodes: Sequence[Node], context: RenderContext, out: List[str]) -> None:
    """Render ``nodes`` in order; errors without a position get the one of their node."""
    for node in nodes:
        try:
            node.render(context, out)
        except TemplateError as error:
            error.locate(context.template, node.line)
            raise


@dataclass(eq=False)
class Text(Node):
    text: str

    def render(self, context: RenderContext, out: List[str]) -> None:
        out.append(self.text)


@dataclass(eq=False)
class Output(Node):
    expression: Expression

    def render(self, context: RenderContext, out: List[str]) -> None:
        out.append(context.to_text(self.expression.evaluate(context)))


@dataclass(eq=False)
class If(Node):
    """``elif`` is an ``If`` of its own, the only node in ``otherwise``."""

    condition: Expression
    body: List[Node]
    otherwise: List[Node]

    def render(self, context: RenderContext, out: List[str]) -> None:
        chosen = self.body if self.condition.evaluate(context) else self.otherwise
        render_all(chosen, context, out)


@dataclass(eq=False)
class For(Node):
    """Renders ``body`` once per item, or ``otherwise`` when there are no items."""

    name: str
    iterable: Expression
    body: List[Node]
    otherwise: List[Node]

    def render(self, context: RenderContext, out: List[str]) -> None:
        value = self.iterable.evaluate(context)
        try:
            items = list(value)
        except TypeError as error:
            raise TemplateRuntimeError(f"cannot loop over {value!r}") from error
        for index, item in enumerate(items, start=1):
            loop = LoopState(index, len(items))
            with context.scope.local({self.name: item, "loop": loop}):
                render_all(self.body, context, out)
        if not items:
            render_all(self.otherwise, context, out)


@dataclass(eq=False)
class Assign(Node):
    name: str
    expression: Expression

    def render(self, context: RenderContext, out: List[str]) -> None:
        context.scope.assign(self.name, self.expression.evaluate(context))


@dataclass(eq=False)
class Include(Node):
    template: Expression

    def render(self, context: RenderContext, out: List[str]) -> None:
        included = context.environment.get_template(self.template.evaluate(context))
        render_all(included.nodes, context.nested(included.name), out)


@dataclass(eq=False)
class Cycle(Node):
    """Prints its values in turn: the next one each time the tag is reached in a render."""

    values: List[Expression]

    def render(self, context: RenderContext, out: List[str]) -> None:
        turn = context.turns.get(self, 0)
        context.turns[self] = turn + 1
        value = self.values[turn % len(self.values)]
        out.append(context.to_text(value.evaluate(context)))
