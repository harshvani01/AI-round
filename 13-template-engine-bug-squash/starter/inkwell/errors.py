"""Exceptions raised by inkwell."""
from __future__ import annotations

from typing import Optional


class TemplateError(Exception):
    """Base class of all inkwell errors; ``str()`` gives ``template:line: message``.

    Code that does not know the position leaves it out. The node or tag that is being
    handled at that moment fills it in with ``locate``.
    """

    def __init__(self, message: str, template: Optional[str] = None, line: Optional[int] = None) -> None:
        super().__init__(message)
        self.message = message
        self.template = template
        self.line = line

    def locate(self, template: str, line: int) -> None:
        """Set the position, unless a more precise one is known already."""
        if self.template is None:
            self.template = template
            self.line = line

    def __str__(self) -> str:
        if self.template is None:
            return self.message
        return f"{self.template}:{self.line}: {self.message}"


class TemplateSyntaxError(TemplateError):
    """The text of the template cannot be parsed."""


class TemplateRuntimeError(TemplateError):
    """The template is valid, but it cannot be rendered with these variables."""


class UndefinedError(TemplateRuntimeError):
    """The template uses a variable, key or attribute that does not exist."""


class TemplateNotFound(TemplateError):
    """The loader does not know a template with this name."""
