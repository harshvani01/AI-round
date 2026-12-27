"""The expression language inside ``{{ }}`` and ``{% %}``: scanner, syntax tree and parser."""
from __future__ import annotations

import operator
import re
from dataclasses import dataclass
from typing import Any, List, Tuple

from .errors import TemplateRuntimeError, TemplateSyntaxError, UndefinedError
from .runtime import RenderContext

# Higher numbers bind tighter; operators with the same number are applied from left to right.
PRECEDENCE = {
    "or": 1,
    "and": 2,
    "==": 4, "!=": 4, "<": 4, "<=": 4, ">": 4, ">=": 4, "in": 4,
    "+": 5, "-": 5,
    "*": 6, "/": 6, "%": 6,
}
NOT_PRECEDENCE = 3

_OPERATIONS = {
    "==": operator.eq, "!=": operator.ne,
    "<": operator.lt, "<=": operator.le, ">": operator.gt, ">=": operator.ge,
    "in": lambda left, right: left in right,
    "+": operator.add, "-": operator.sub,
    "*": operator.mul, "/": operator.truediv, "%": operator.mod,
}
_CONSTANTS = {"true": True, "false": False, "none": None}
_WORD_OPERATORS = {"and", "or", "not", "in"}
_PART = re.compile(
    r"""\s*(?:
        (?P<number>\d+(?:\.\d+)?)
      | (?P<string>"[^"]*"|'[^']*')
      | (?P<name>[A-Za-z_]\w*)
      | (?P<symbol>==|!=|<=|>=|[-+*/%<>|.,()\[\]])
    )""",
    re.VERBOSE,
)


class Expression:
    """A node of the syntax tree; one tree is evaluated once per render or more often."""

    def evaluate(self, context: RenderContext) -> Any:
        raise NotImplementedError


@dataclass(frozen=True)
class Literal(Expression):
    value: Any

    def evaluate(self, context: RenderContext) -> Any:
        return self.value


@dataclass(frozen=True)
class Name(Expression):
    name: str

    def evaluate(self, context: RenderContext) -> Any:
        return context.scope.lookup(self.name)


@dataclass(frozen=True)
class Lookup(Expression):
    """``target.key`` or ``target[key]``: a mapping key or list index first, then an attribute."""

    target: Expression
    key: Expression

    def evaluate(self, context: RenderContext) -> Any:
        target, key = self.target.evaluate(context), self.key.evaluate(context)
        try:
            return target[key]
        except (TypeError, LookupError):
            if isinstance(key, str) and not key.startswith("_") and hasattr(target, key):
                return getattr(target, key)
        raise UndefinedError(f"{type(target).__name__} has no item or attribute {key!r}")


@dataclass(frozen=True)
class Unary(Expression):
    symbol: str
    operand: Expression

    def evaluate(self, context: RenderContext) -> Any:
        value = self.operand.evaluate(context)
        if self.symbol == "not":
            return not value
        try:
            return -value
        except TypeError as error:
            raise TemplateRuntimeError(f"cannot compute -{value!r}: {error}") from error


@dataclass(frozen=True)
class Binary(Expression):
    symbol: str
    left: Expression
    right: Expression

    def evaluate(self, context: RenderContext) -> Any:
        left = self.left.evaluate(context)
        if self.symbol == "and":
            return left and self.right.evaluate(context)
        if self.symbol == "or":
            return left or self.right.evaluate(context)
        right = self.right.evaluate(context)
        try:
            return _OPERATIONS[self.symbol](left, right)
        except (TypeError, ZeroDivisionError) as error:
            raise TemplateRuntimeError(f"cannot compute {left!r} {self.symbol} {right!r}: {error}") from error


@dataclass(frozen=True)
class Filtered(Expression):
    """``operand|name(arguments)``. Only ``default`` accepts an operand that is not defined."""

    operand: Expression
    name: str
    arguments: Tuple[Expression, ...]

    def evaluate(self, context: RenderContext) -> Any:
        if self.name not in context.filters:
            raise TemplateRuntimeError(f"there is no filter named '{self.name}'")
        try:
            value = self.operand.evaluate(context)
        except UndefinedError:
            if self.name != "default":
                raise
            value = None
        arguments = [argument.evaluate(context) for argument in self.arguments]
        try:
            return context.filters[self.name](value, *arguments)
        except (TypeError, ValueError) as error:
            raise TemplateRuntimeError(f"filter '{self.name}' failed on {value!r}: {error}") from error


class ExpressionParser:
    """Parses the text of one output or tag into a syntax tree."""

    def __init__(self, text: str) -> None:
        self.text = text
        self.parts = _scan(text)
        self.index = 0

    def parse(self) -> Expression:
        """Parse the whole text as one expression."""
        expression = self._chain(1)
        if self.parts[self.index][0] != "end":
            raise self._unexpected()
        return expression

    def parse_values(self) -> List[Expression]:
        """Parse the whole text as values with spaces between them: ``"odd" "even"``."""
        values = []
        while self.parts[self.index][0] != "end":
            values.append(self._value())
        return values

    def _chain(self, lowest: int) -> Expression:
        """Parse operands that are joined by operators of precedence ``lowest`` or higher."""
        left = self._operand()
        while PRECEDENCE.get(self._symbol(), 0) >= lowest:
            symbol = self._advance()
            right = self._chain(PRECEDENCE[symbol] + 1)
            left = Binary(symbol, left, right)
        return left

    def _operand(self) -> Expression:
        if self._accept("not"):
            return Unary("not", self._chain(NOT_PRECEDENCE + 1))
        if self._accept("-"):
            return Unary("-", self._operand())
        return self._value()

    def _value(self) -> Expression:
        """Parse a value with everything attached to it: ``a.b``, ``a[0]``, ``a|join(", ")``."""
        value = self._atom()
        while True:
            if self._accept("."):
                value = Lookup(value, Literal(self._name()))
            elif self._accept("["):
                value = Lookup(value, self._chain(1))
                self._require("]")
            elif self._accept("|"):
                value = Filtered(value, self._name(), self._arguments())
            else:
                return value

    def _arguments(self) -> Tuple[Expression, ...]:
        arguments: List[Expression] = []
        if self._accept("("):
            while not self._accept(")"):
                if arguments:
                    self._require(",")
                arguments.append(self._chain(1))
        return tuple(arguments)

    def _atom(self) -> Expression:
        kind, value = self.parts[self.index]
        if kind == "number":
            self._advance()
            return Literal(float(value) if "." in value else int(value))
        if kind == "string":
            self._advance()
            return Literal(value[1:-1])
        if kind == "name":
            self._advance()
            return Literal(_CONSTANTS[value]) if value in _CONSTANTS else Name(value)
        self._require("(")
        inner = self._chain(1)
        self._require(")")
        return inner

    def _symbol(self) -> str:
        kind, value = self.parts[self.index]
        return value if kind == "symbol" else ""

    def _advance(self) -> str:
        value = self.parts[self.index][1]
        self.index += 1
        return value

    def _accept(self, symbol: str) -> bool:
        if self._symbol() != symbol:
            return False
        self._advance()
        return True

    def _require(self, symbol: str) -> None:
        if not self._accept(symbol):
            raise self._unexpected()

    def _name(self) -> str:
        if self.parts[self.index][0] != "name":
            raise self._unexpected()
        return self._advance()

    def _unexpected(self) -> TemplateSyntaxError:
        found = self.parts[self.index][1] or "end"
        return TemplateSyntaxError(f"unexpected {found} in '{self.text}'")


def _scan(text: str) -> List[Tuple[str, str]]:
    """Split an expression into (kind, value) pairs; the last one is ``("end", "")``."""
    text = text.rstrip()
    parts: List[Tuple[str, str]] = []
    pos = 0
    while pos < len(text):
        match = _PART.match(text, pos)
        if match is None:
            raise TemplateSyntaxError(f"cannot read '{text[pos:].lstrip()}' in '{text}'")
        kind = match.lastgroup or ""
        value = match.group(kind)
        if value in _WORD_OPERATORS:
            kind = "symbol"
        parts.append((kind, value))
        pos = match.end()
    parts.append(("end", ""))
    return parts
