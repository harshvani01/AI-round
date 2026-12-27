"""Reads the staff's suggestion lists.

A list is a text file with one word per line.  ``#`` starts a comment.
"""
from __future__ import annotations

from pathlib import Path
from typing import List, NamedTuple, Union

from .tiles import can_spell


class WordList(NamedTuple):
    """A parsed list: ``words`` can go on the board, ``skipped`` cannot be spelled.

    Both keep the order of the file.
    """

    words: List[str]
    skipped: List[str]


def parse_words(text: str) -> WordList:
    """Parse the text of a suggestion list.

    Comments and blank lines are ignored.  Words are trimmed and lowercased.  A word that
    is in the list more than once is kept only at its first place.
    """
    lines = (line.split("#", 1)[0] for line in text.splitlines())
    words: List[str] = []
    skipped: List[str] = []
    for line in dict.fromkeys(lines):
        word = line.strip().lower()
        if not word:
            continue
        if can_spell(word):
            words.append(word)
        else:
            skipped.append(word)
    return WordList(words, skipped)


def load_words(path: Union[str, Path]) -> WordList:
    """Read and parse the suggestion list in the file ``path``."""
    return parse_words(Path(path).read_text(encoding="utf-8"))
