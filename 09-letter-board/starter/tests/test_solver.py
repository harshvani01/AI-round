import unittest

from helpers import (
    CAFE_LIST, brute_force, check_choice, check_equal, everyday_list, small_random_list,
)
from letterboard.solver import best_board, is_valid_board
from letterboard.wordlist import load_words


class IsValidBoardTests(unittest.TestCase):
    def test_words_without_a_shared_letter_are_a_valid_board(self):
        self.assertTrue(is_valid_board(["tea", "fog", "milk"]))
        self.assertTrue(is_valid_board([]))

    def test_words_that_share_a_letter_are_not_a_valid_board(self):
        self.assertFalse(is_valid_board(["tea", "fog", "jet"]))

    def test_a_word_that_needs_a_tile_twice_is_never_valid(self):
        self.assertFalse(is_valid_board(["cocoa"]), "'cocoa' needs a tile twice")


class BestBoardTests(unittest.TestCase):
    def check(self, words, tiles):
        check_choice(self, words, best_board(words), tiles)

    def test_an_empty_list_gives_an_empty_board(self):
        check_equal(self, best_board([]), [], "best_board([])")

    def test_a_single_word_goes_up(self):
        check_equal(self, best_board(["chai"]), ["chai"], "best_board(['chai'])")

    def test_words_that_cannot_be_spelled_are_ignored(self):
        self.check(["cocoa", "latte", "Quiche", "jug"], 3)
        self.check(["", "7up", "ice tea", "caf\u00e9", "jug"], 3)
        self.check(["cocoa", "latte"], 0)

    def test_putting_up_the_longest_word_first_is_not_enough(self):
        self.check(["crumpet", "smoky", "whip", "craft", "blend"], 19)
        self.check(everyday_list(), 25)

    def test_the_words_come_back_in_the_order_of_the_list(self):
        words = ["whip", "blend", "smoky", "craft"]
        check_equal(self, best_board(words), words, "best_board")
        check_equal(self, best_board(tuple(words)), words, "best_board of a tuple")

    def test_the_word_list_is_not_modified(self):
        words = ["jug", "crumpet", "Tea", "cocoa", "jug", "blend"]
        before = list(words)
        best_board(words)
        check_equal(self, words, before, "the list after best_board")

    def test_anagrams_go_up_the_way_they_are_written_in_the_list(self):
        self.check(["stale", "rhino", "least", "duck", "tales", "steal"], 14)

    def test_the_cafe_list_fills_22_tiles(self):
        self.check(load_words(CAFE_LIST).words, 22)

    def test_random_lists_match_a_brute_force_search(self):
        for seed in range(150):
            words = small_random_list(seed)
            self.check(words, brute_force(words)[-1])


if __name__ == "__main__":
    unittest.main()
