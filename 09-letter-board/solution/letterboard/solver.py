"""Decides which suggestions go up, so that as many tiles as possible are used."""
from __future__ import annotations

from collections import defaultdict
from itertools import combinations
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

from .tiles import can_spell, clash, mask_of, tile_count

Choice = Tuple[int, Tuple[int, ...]]  # number of tiles, and the letter sets that use them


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
    if max_words is not None and max_words < 0:
        raise ValueError(f"max_words must not be negative, got {max_words}")

    # Words with the same letters are interchangeable: remember where each letter set comes first.
    position_of: Dict[int, int] = {}
    for position, word in enumerate(words):
        if can_spell(word):
            position_of.setdefault(mask_of(word), position)

    rows = len(position_of) if max_words is None else max_words
    chosen = _most_tiles(position_of, rows)
    return [words[position] for position in sorted(position_of[mask] for mask in chosen)]


def _most_tiles(masks: Iterable[int], rows: int) -> Tuple[int, ...]:
    """Up to ``rows`` of ``masks`` that share no letter and have the most letters together."""
    by_lowest: Dict[int, List[Tuple[int, int]]] = defaultdict(list)
    usable = longest = 0
    for mask in sorted(masks, key=tile_count, reverse=True):
        by_lowest[mask & -mask].append((mask, tile_count(mask)))
        usable |= mask
        longest = max(longest, tile_count(mask))
    memo: Dict[Tuple[int, int], Choice] = {}

    def solve(free: int, rows: int) -> Choice:
        """The best choice of at most ``rows`` words that only use ``free`` letters."""
        letters_left = tile_count(free)
        rows = min(rows, letters_left)  # every word takes at least one letter
        if rows == 0:
            return 0, ()
        state = (free, rows)  # how the other letters were used does not matter
        if state in memo:
            return memo[state]

        ceiling = min(letters_left, rows * longest)  # no choice can use more tiles than this
        best: Choice = (0, ())
        # The lowest free letter is used by one of its words, or its tile stays in the box.
        lowest = free & -free
        for mask, size in by_lowest[lowest]:
            if best[0] == ceiling:
                break
            if mask & free == mask:
                tiles, others = solve(free ^ mask, rows - 1)
                if tiles + size > best[0]:
                    best = (tiles + size, (mask,) + others)
        if best[0] < min(ceiling, letters_left - 1):
            best = max(best, solve(free ^ lowest, rows))
        memo[state] = best
        return best

    # A letter that no word uses would only lift the ceiling out of reach, so it is not free.
    return solve(usable, rows)[1]
