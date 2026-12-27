"""Decides which suggestions go up, so that as many tiles as possible are used."""
from __future__ import annotations

from itertools import combinations
from typing import List, Optional, Sequence

from .tiles import can_spell, clash


def is_valid_board(words: Sequence[str]) -> bool:
    """Whether all ``words`` can be up at the same time.

    Every word can be spelled, and no two of them share a letter.
    """
    if not all(can_spell(word) for word in words):
        return False
    return not any(clash(a, b) for a, b in combinations(words, 2))


def best_board(words: Sequence[str], max_words: Optional[int] = None) -> List[str]:
    """Choose from ``words`` a valid board that uses as many tiles as possible.

    The chosen words come back in the order of ``words``, which is not modified.  Words that
    cannot be spelled are ignored.  If several choices use the same number of tiles, any of
    them may be returned.

    ``max_words`` is the number of rows on the board: at most that many words are chosen.
    None means no limit, a negative number raises ValueError.
    """
    raise NotImplementedError("best_board() is not implemented yet")
