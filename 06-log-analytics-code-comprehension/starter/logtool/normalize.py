"""Collapse request paths into low-cardinality endpoint templates."""

from __future__ import annotations

import re

_UUID_SEGMENT = re.compile(
    r"/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}(?=/|$)"
)
_NUMERIC_SEGMENT = re.compile(r"/\d+(?=/|$)")


def normalize_path(path: str) -> str:
    """Return the endpoint template for a request path.

    The query string and fragment are dropped, a trailing slash is ignored,
    UUID segments become ``:uuid`` and all-digit segments become ``:id``.
    Segments that merely contain digits (``v2``, ``123abc``) are left alone.
    """
    path = path.split("?", 1)[0].split("#", 1)[0]
    if len(path) > 1:
        path = path.rstrip("/") or "/"
    path = _UUID_SEGMENT.sub("/:uuid", path, count=1)
    path = _NUMERIC_SEGMENT.sub("/:id", path, count=1)
    return path


def endpoint_key(method: str, path: str) -> str:
    """Return the label requests are grouped under, e.g. ``GET /orders/:id``."""
    return f"{method.upper()} {normalize_path(path)}"
