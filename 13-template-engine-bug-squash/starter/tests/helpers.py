"""Assertions shared by the test files; each failure says what was rendered and what was expected."""
from __future__ import annotations

import os
import unittest
from typing import Any

from inkwell import Environment, TemplateError

TEMPLATES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "templates")


def lines(*rows: str) -> str:
    """Write a template line by line: the first argument is line 1."""
    return "\n".join(rows)


class TemplateTestCase(unittest.TestCase):
    def assertText(self, actual: str, expected: str, what: str = "the template") -> None:
        if actual != expected:
            self.fail(f"{what} gave {actual!r}, expected {expected!r}")

    def assertRenders(self, source: str, expected: str, **variables: Any) -> None:
        """Render ``source`` once, in a new environment."""
        actual = Environment().from_string(source, "page.html").render(**variables)
        self.assertText(actual, expected, source.replace("\n", "\\n"))

    def assertErrorAt(self, position: str, source: str, **variables: Any) -> TemplateError:
        """Parse and render ``source`` as page.html; it must fail with an error at ``position``."""
        with self.assertRaises(TemplateError) as caught:
            Environment().from_string(source, "page.html").render(**variables)
        self.assertPosition(caught.exception, position)
        return caught.exception

    def assertPosition(self, error: TemplateError, position: str) -> None:
        actual = f"{error.template}:{error.line}"
        if actual != position:
            self.fail(f"\"{error.message}\" was reported at {actual}, but it is at {position}")
