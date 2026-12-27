"""The board on the wall: which words are up and which tiles are still in the box."""
from __future__ import annotations

from typing import List

from .tiles import ALL_TILES, can_spell, letters_of, mask_of, tile_count


class TileInUse(Exception):
    """Raised when a word needs tiles that are already on the board."""

    def __init__(self, word: str, letters: str) -> None:
        super().__init__(f"{word!r} needs tiles that are already up: {', '.join(letters)}")
        self.word = word
        self.letters = letters


class Board:
    """The words that are up right now.  There is exactly one tile for each letter a-z."""

    def __init__(self) -> None:
        self._words: List[str] = []
        self._used = 0

    @property
    def words(self) -> List[str]:
        """The words on the board, in the order in which they went up."""
        return list(self._words)

    @property
    def free_letters(self) -> str:
        """The letters whose tile is still in the box, in alphabetical order."""
        return letters_of(ALL_TILES & ~self._used)

    @property
    def tiles_used(self) -> int:
        """How many tiles are on the board."""
        return tile_count(self._used)

    def add(self, word: str) -> None:
        """Put ``word`` up.

        Raises ValueError if the word cannot be spelled with one tile per letter, and
        TileInUse, which names the letters, if some of its tiles are already up.  The board
        does not change in either case.
        """
        if not can_spell(word):
            raise ValueError(f"{word!r} cannot be spelled with one tile per letter")
        mask = mask_of(word)
        taken = mask & self._used
        if taken:
            raise TileInUse(word, letters_of(taken))
        self._words.append(word)
        self._used |= mask

    def remove(self, word: str) -> None:
        """Take ``word`` down and put its tiles back in the box.

        Raises KeyError if the word is not on the board.
        """
        if word not in self._words:
            raise KeyError(word)
        self._words.remove(word)
        self._used &= ~mask_of(word)
