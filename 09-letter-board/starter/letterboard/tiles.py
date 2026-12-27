"""The 26 letter tiles, and sets of letters stored as bit masks.

Bit 0 stands for the tile ``a``, bit 25 for the tile ``z``.
"""
from __future__ import annotations

ALPHABET = "abcdefghijklmnopqrstuvwxyz"
ALL_TILES = (1 << len(ALPHABET)) - 1


def mask_of(word: str) -> int:
    """The set of letters in ``word``.

    A letter that occurs twice sets its bit once.  Raises ValueError for any character
    that is not one of the lowercase letters a-z.
    """
    mask = 0
    for letter in word:
        if not "a" <= letter <= "z":
            raise ValueError(f"there is no tile for {letter!r} (in {word!r})")
        mask |= 1 << (ord(letter) - ord("a"))
    return mask


def letters_of(mask: int) -> str:
    """The letters in the set ``mask``, in alphabetical order."""
    return "".join(letter for bit, letter in enumerate(ALPHABET) if mask >> bit & 1)


def tile_count(mask: int) -> int:
    """How many letters are in the set ``mask``."""
    return mask.bit_length()


def can_spell(word: str) -> bool:
    """Whether the tiles are enough to put up ``word``.

    True for a word of lowercase letters a-z, at least one letter long, in which no
    letter occurs twice.
    """
    if not word or not all("a" <= letter <= "z" for letter in word):
        return False
    return all(letter != following for letter, following in zip(word, word[1:]))


def clash(a: str, b: str) -> bool:
    """Whether the words ``a`` and ``b`` share a letter, so they cannot be up together."""
    return bool(mask_of(a) & mask_of(b))
