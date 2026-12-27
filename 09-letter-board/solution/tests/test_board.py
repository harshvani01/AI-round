import unittest

from helpers import check_equal
from letterboard.board import Board, TileInUse


class BoardTests(unittest.TestCase):
    def setUp(self):
        self.board = Board()

    def test_a_new_board_has_every_tile_in_the_box(self):
        check_equal(self, self.board.words, [], "words")
        check_equal(self, self.board.free_letters, "abcdefghijklmnopqrstuvwxyz", "free letters")

    def test_a_word_that_goes_up_takes_its_tiles_out_of_the_box(self):
        self.board.add("tea")
        check_equal(self, self.board.free_letters, "bcdfghijklmnopqrsuvwxyz", "free letters")

    def test_words_are_listed_in_the_order_they_went_up(self):
        for word in ("tea", "fog", "milk"):
            self.board.add(word)
        check_equal(self, self.board.words, ["tea", "fog", "milk"], "words")

    def test_tiles_used_counts_the_letters_that_are_up(self):
        self.board.add("tea")
        self.board.add("fog")
        self.assertEqual(self.board.tiles_used, 6, "tiles used by tea and fog")

    def test_a_word_that_needs_a_used_tile_is_refused_with_the_letters(self):
        self.board.add("milk")
        with self.assertRaises(TileInUse) as caught:
            self.board.add("whisk")
        check_equal(self, caught.exception.letters, "ik", "letters in TileInUse")
        check_equal(self, self.board.words, ["milk"], "words")

    def test_a_word_that_needs_a_tile_twice_is_refused(self):
        with self.assertRaises(ValueError, msg="adding 'cocoa'"):
            self.board.add("cocoa")

    def test_a_refused_word_leaves_the_board_as_it_was(self):
        self.board.add("blend")
        with self.assertRaises(ValueError, msg="adding 'cocoa'"):
            self.board.add("cocoa")
        check_equal(self, self.board.words, ["blend"], "words")
        self.assertEqual(self.board.tiles_used, 5, "tiles used by blend")

    def test_a_word_that_comes_down_puts_its_tiles_back_in_the_box(self):
        self.board.add("tea")
        self.board.add("fog")
        self.board.remove("tea")
        check_equal(self, self.board.words, ["fog"], "words")
        check_equal(self, self.board.free_letters, "abcdehijklmnpqrstuvwxyz", "free letters")

    def test_taking_down_a_word_that_is_not_up_raises_key_error(self):
        self.board.add("tea")
        with self.assertRaises(KeyError):
            self.board.remove("eat")


if __name__ == "__main__":
    unittest.main()
