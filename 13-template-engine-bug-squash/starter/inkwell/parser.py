"""Builds the node tree of a template from its tokens."""
from __future__ import annotations

import re
from typing import List, Tuple

from . import nodes
from .errors import TemplateSyntaxError
from .expressions import ExpressionParser
from .lexer import OUTPUT, TAG, TEXT, Lexer, Token

_TAG = re.compile(r"(\w*)\s*(.*)", re.DOTALL)
_FOR = re.compile(r"([A-Za-z_]\w*)\s+in\s+(.+)", re.DOTALL)
_SET = re.compile(r"([A-Za-z_]\w*)\s*=\s*(.+)", re.DOTALL)


class TemplateParser:
    """Reads the tokens of one template from left to right."""

    def __init__(self, source: str, template: str) -> None:
        self.template = template
        self.tokens = Lexer(source, template).tokenize()
        self.index = 0

    def parse(self) -> List[nodes.Node]:
        """Parse the whole template."""
        body: List[nodes.Node] = []
        while self.index < len(self.tokens):
            body.append(self._node(self._next()))
        return body

    def _next(self) -> Token:
        token = self.tokens[self.index]
        self.index += 1
        return token

    def _body(self, *ends: str) -> Tuple[List[nodes.Node], Token]:
        """Parse up to the first tag that is named in ``ends``; return the nodes and that tag."""
        body: List[nodes.Node] = []
        while self.index < len(self.tokens):
            token = self._next()
            if token.kind == TAG and _split(token)[0] in ends:
                return body, token
            body.append(self._node(token))
        raise TemplateSyntaxError(f"'{{% {ends[-1]} %}}' is missing")

    def _node(self, token: Token) -> nodes.Node:
        """Build the node that starts with ``token``; its errors are reported at that token."""
        try:
            if token.kind == TEXT:
                return nodes.Text(token.line, token.value)
            if token.kind == OUTPUT:
                return nodes.Output(token.line, ExpressionParser(token.value).parse())
            return self._tag(token)
        except TemplateSyntaxError as error:
            error.locate(self.template, token.line)
            raise

    def _tag(self, token: Token) -> nodes.Node:
        name, rest = _split(token)
        if name == "if":
            return self._if(token.line, rest)
        if name == "for":
            return self._for(token.line, rest)
        if name == "set":
            variable, expression = self._match(_SET, rest, "set name = value")
            return nodes.Assign(token.line, variable, ExpressionParser(expression).parse())
        if name == "include":
            return nodes.Include(token.line, ExpressionParser(rest).parse())
        if name == "cycle":
            values = ExpressionParser(rest).parse_values()
            if not values:
                raise TemplateSyntaxError("'cycle' needs at least one value")
            return nodes.Cycle(token.line, values)
        raise TemplateSyntaxError(f"unexpected tag '{name}'")

    def _if(self, line: int, rest: str) -> nodes.If:
        try:
            condition = ExpressionParser(rest).parse()
        except TemplateSyntaxError as error:
            error.locate(self.template, line)  # an elif has a line of its own
            raise
        body, end = self._body("elif", "else", "endif")
        otherwise: List[nodes.Node] = []
        name, rest = _split(end)
        if name == "elif":
            otherwise = [self._if(end.line, rest)]
        elif name == "else":
            otherwise, _ = self._body("endif")
        return nodes.If(line, condition, body, otherwise)

    def _for(self, line: int, rest: str) -> nodes.For:
        variable, expression = self._match(_FOR, rest, "for name in values")
        iterable = ExpressionParser(expression).parse()
        body, end = self._body("else", "endfor")
        otherwise: List[nodes.Node] = []
        if _split(end)[0] == "else":
            otherwise, _ = self._body("endfor")
        return nodes.For(line, variable, iterable, body, otherwise)

    @staticmethod
    def _match(pattern: re.Pattern[str], text: str, usage: str) -> Tuple[str, str]:
        match = pattern.fullmatch(text)
        if match is None:
            raise TemplateSyntaxError(f"expected '{{% {usage} %}}'")
        return match.group(1), match.group(2)


def _split(token: Token) -> Tuple[str, str]:
    """The name of a tag and the text after it."""
    match = _TAG.match(token.value)
    return match.group(1), match.group(2)
