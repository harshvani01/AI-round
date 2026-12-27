import unittest

from helpers import CAFE_LIST, brute_force, check_choice, check_equal, small_random_list
from letterboard.solver import best_board
from letterboard.wordlist import load_words


class MaxWordsTests(unittest.TestCase):
    """``max_words`` is the number of rows on the board."""

    def check(self, words, max_words, tiles):
        check_choice(self, words, best_board(words, max_words=max_words), tiles, max_words)

    def test_no_more_words_go_up_than_there_are_rows(self):
        self.check(load_words(CAFE_LIST).words, 4, 19)

    def test_fewer_rows_can_need_completely_different_words(self):
        self.check(load_words(CAFE_LIST).words, 2, 12)

    def test_more_rows_than_words_change_nothing(self):
        self.check(["crumpet", "blend", "craft", "smoky"], 50, 15)

    def test_no_rows_give_an_empty_board(self):
        check_equal(self, best_board(["tea", "fog"], max_words=0), [], "best_board with 0 rows")

    def test_a_negative_number_of_rows_is_rejected(self):
        for words in (["tea", "fog"], []):
            with self.assertRaises(ValueError, msg=f"max_words=-1 for {words}"):
                best_board(words, max_words=-1)

    def test_random_lists_with_few_rows_match_a_brute_force_search(self):
        for seed in range(150, 300):
            words = small_random_list(seed)
            most = brute_force(words)
            for rows in range(min(5, len(words))):
                self.check(words, rows, most[rows])


if __name__ == "__main__":
    unittest.main()
