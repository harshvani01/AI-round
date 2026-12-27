"""inkwell, a small text template engine without dependencies.

    from inkwell import DictLoader, Environment

    env = Environment(DictLoader({"hello.txt": "Hello {{ name|default('you') }}!"}))
    env.get_template("hello.txt").render(name="Ada")  # Hello Ada!
"""
from .environment import DictLoader, Environment, FolderLoader, Template
from .errors import TemplateError, TemplateNotFound, TemplateRuntimeError, TemplateSyntaxError, UndefinedError
from .filters import SafeText

__all__ = [
    "DictLoader",
    "Environment",
    "FolderLoader",
    "SafeText",
    "Template",
    "TemplateError",
    "TemplateNotFound",
    "TemplateRuntimeError",
    "TemplateSyntaxError",
    "UndefinedError",
]
