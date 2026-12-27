"""The public entry points: loaders, ``Environment`` and ``Template``."""
from __future__ import annotations

import os
from typing import Any, Callable, Dict, List, Mapping, Optional, Union

from .errors import TemplateNotFound
from .filters import FILTERS
from .nodes import render_all
from .parser import TemplateParser
from .runtime import RenderContext, Scope


class DictLoader:
    """Finds templates in a dictionary that maps names to source text."""

    def __init__(self, templates: Mapping[str, str]) -> None:
        self.templates = templates

    def load(self, name: str) -> str:
        """Return the source of the template called ``name``."""
        if name not in self.templates:
            raise TemplateNotFound(f"there is no template named '{name}'")
        return self.templates[name]


class FolderLoader:
    """Finds templates in the files of a folder; names look like ``mail/welcome.txt``."""

    def __init__(self, folder: Union[str, os.PathLike]) -> None:
        self.folder = os.path.abspath(folder)

    def load(self, name: str) -> str:
        """Return the source of the template called ``name``."""
        path = os.path.abspath(os.path.join(self.folder, name))
        if not path.startswith(self.folder + os.sep) or not os.path.isfile(path):
            raise TemplateNotFound(f"there is no template named '{name}'")
        with open(path, encoding="utf-8") as file:
            return file.read()


class Template:
    """A parsed template. It can be rendered any number of times."""

    def __init__(self, source: str, name: str, environment: Environment) -> None:
        self.name = name
        self.environment = environment
        self.nodes = TemplateParser(source, name).parse()

    def render(self, **variables: Any) -> str:
        """Fill in ``variables`` and return the finished text."""
        out: List[str] = []
        render_all(self.nodes, RenderContext(self.environment, self.name, Scope(variables)), out)
        return "".join(out)


class Environment:
    """The loader, the settings and the filters that a group of templates shares."""

    def __init__(
        self,
        loader: Optional[Union[DictLoader, FolderLoader]] = None,
        autoescape: bool = True,
        filters: Optional[Mapping[str, Callable[..., Any]]] = None,
    ) -> None:
        self.loader = loader if loader is not None else DictLoader({})
        self.autoescape = autoescape
        self.filters: Dict[str, Callable[..., Any]] = {**FILTERS, **(filters or {})}
        self._cache: Dict[str, Template] = {}

    def from_string(self, source: str, name: str = "<string>") -> Template:
        """Parse ``source`` into a template that is not cached."""
        return Template(source, name, self)

    def get_template(self, name: str) -> Template:
        """Return the template called ``name``; it is loaded and parsed only once."""
        if name not in self._cache:
            self._cache[name] = self.from_string(self.loader.load(name), name)
        return self._cache[name]
