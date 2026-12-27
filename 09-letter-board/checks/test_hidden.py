"""Hidden checks: lists that you have not seen.  Run them when you are done:

    node scripts/check.mjs 9

They find solvers that are only right for the lists in tests/.  The numbers come from two exact
solvers that work in different ways.
"""
import random
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tests"))

from helpers import (  # noqa: E402
    FEW_CONSONANTS, VOWELS, best_board_in_time, brute_force, check_choice, dense_list, everyday_list, pseudo_word,
    small_random_list, stingy_list,
)
from letterboard.solver import best_board  # noqa: E402

# seed of the list -> most tiles without a limit, with 4 rows and with 3 rows
EVERYDAY = {
    1: (23, 21, 18),
    3: (22, 21, 18),
    5: (25, 21, 19),
    6: (23, 22, 20),
    7: (21, 20, 17),
    9: (23, 21, 19),
}


def decoy_list(seed: int = 2):
    """3,000 words over 18 letters.

    The best board needs three words of four letters with one vowel each.  The 800 longest words
    have two vowels each, and there are only five vowels: every board with such a word is worse.
    """
    rng = random.Random(seed)
    vowels, consonants = rng.sample(VOWELS, 3), rng.sample(FEW_CONSONANTS, 9)
    words = {}
    for i, vowel in enumerate(vowels):
        words["".join(rng.sample([vowel] + consonants[3 * i:3 * i + 3], 4))] = None
    while len(words) < 803:
        words[pseudo_word(rng, 2, 3, FEW_CONSONANTS)] = None
    while len(words) < 3_000:
        words[pseudo_word(rng, 1, 2, FEW_CONSONANTS)] = None
    return rng.sample(list(words), len(words))


class HiddenChecks(unittest.TestCase):
    def check(self, words, tiles, max_words=None):
        check_choice(self, words, best_board_in_time(words, max_words), tiles, max_words)

    def test_a_list_whose_longest_words_lead_the_wrong_way(self):
        self.check(decoy_list(), 18)

    def test_the_same_list_with_four_rows(self):
        self.check(decoy_list(), 17, max_words=4)

    def test_other_dense_lists(self):
        for seed in (11, 23, 98):
            self.check(dense_list(seed), 25)

    def test_other_stingy_lists(self):
        self.check(stingy_list(2), 15)
        self.check(stingy_list(3), 13, max_words=3)

    def test_other_everyday_lists(self):
        for seed, expected in EVERYDAY.items():
            for tiles, max_words in zip(expected, (None, 4, 3)):
                self.check(everyday_list(seed), tiles, max_words)

    def test_other_random_lists_match_a_brute_force_search(self):
        best_board([])
        for seed in range(1_000, 1_150):
            words = small_random_list(seed)
            most = brute_force(words)
            for rows in range(len(words) + 1):
                check_choice(self, words, best_board(words, max_words=rows), most[rows], rows)


if __name__ == "__main__":
    unittest.main()
