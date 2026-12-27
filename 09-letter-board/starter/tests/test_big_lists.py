import unittest

from helpers import anagram_flood, best_board_in_time, check_choice, dense_list, stingy_list


class BigListTests(unittest.TestCase):
    """Each list is solved in a child process that is killed after 10 seconds.

    To work on one list only:  python -m unittest discover -s tests -k flood
    """

    def check(self, words, tiles, max_words=None):
        check_choice(self, words, best_board_in_time(words, max_words), tiles, max_words)

    def test_the_anagram_flood_is_solved_in_time(self):
        self.check(anagram_flood(), 23)

    def test_the_dense_list_is_solved_in_time(self):
        self.check(dense_list(), 25)

    def test_the_dense_list_with_three_rows_is_solved_in_time(self):
        self.check(dense_list(), 21, max_words=3)

    def test_the_stingy_list_is_solved_in_time(self):
        self.check(stingy_list(), 15)

    def test_the_stingy_list_with_four_rows_is_solved_in_time(self):
        self.check(stingy_list(), 14, max_words=4)


if __name__ == "__main__":
    unittest.main()
