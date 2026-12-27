"""Cuts template source into tokens: plain text, ``{{ output }}`` and ``{% tag %}``."""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import List, Match

from .errors import TemplateSyntaxError

TEXT = "text"
OUTPUT = "output"
TAG = "tag"

_OPENER = re.compile(r"(\{\{|\{%|\{#)(-?)")
_CLOSERS = {
    "{{": re.compile(r"(-?)\}\}"),
    "{%": re.compile(r"(-?)%\}"),
    "{#": re.compile(r"(-?)#\}"),
}
_END_RAW = re.compile(r"\{%(-?)\s*endraw\s*(-?)%\}")
_WHITESPACE = re.compile(r"\s*")


@dataclass(frozen=True)
class Token:
    """One piece of a template; ``line`` is the line it starts on, counted from 1."""

    kind: str
    value: str
    line: int


class Lexer:
    """Reads one template from the first character to the last.

    ``pos`` is the offset of the next character to read, ``line`` is the line it is on.
    """

    def __init__(self, source: str, template: str) -> None:
        self.source = source
        self.template = template
        self.pos = 0
        self.line = 1
        self.tokens: List[Token] = []

    def tokenize(self) -> List[Token]:
        """Return the tokens in source order; comments leave no token behind."""
        while self.pos < len(self.source):
            opener = _OPENER.search(self.source, self.pos)
            if opener is None:
                self._read_text(len(self.source))
            else:
                self._read_text(opener.start(), trim_end=bool(opener.group(2)))
                self._read_markup(opener)
        return self.tokens

    def _read_text(self, end: int, trim_end: bool = False) -> None:
        line = self.line
        text = self._take(end)
        if trim_end:
            text = text.rstrip()
        if text:
            self.tokens.append(Token(TEXT, text, line))

    def _read_markup(self, opener: Match[str]) -> None:
        """Read one output, tag or comment, from its opening to its closing braces."""
        kind, line = opener.group(1), self.line
        closer = _CLOSERS[kind].search(self.source, opener.end())
        if closer is None:
            raise TemplateSyntaxError(f"'{kind}' is never closed", self.template, line)
        body = ""
        if kind != "{#":
            self._skip_to(opener.end())
            body = self._take(closer.start()).strip()
        self._skip_to(closer.end())
        if closer.group(1):
            self._skip_whitespace()

        if kind == "{{":
            self.tokens.append(Token(OUTPUT, body, line))
        elif body == "raw":
            self._read_raw(line)
        elif kind == "{%":
            self.tokens.append(Token(TAG, body, line))

    def _read_raw(self, line: int) -> None:
        """Copy everything up to ``{% endraw %}`` as text, markup included."""
        closer = _END_RAW.search(self.source, self.pos)
        if closer is None:
            raise TemplateSyntaxError("'{% raw %}' is never closed", self.template, line)
        self._read_text(closer.start(), trim_end=bool(closer.group(1)))
        self._skip_to(closer.end())
        if closer.group(2):
            self._skip_whitespace()

    def _skip_whitespace(self) -> None:
        self._skip_to(_WHITESPACE.match(self.source, self.pos).end())

    def _take(self, end: int) -> str:
        """Return the source from the current position to ``end`` and move there."""
        chunk = self.source[self.pos:end]
        self.line += chunk.count("\n")
        self.pos = end
        return chunk

    def _skip_to(self, end: int) -> None:
        """Move to ``end``; what lies between is not part of any token."""
        self.line += self.source.count("\n", self.pos, end)
        self.pos = end
