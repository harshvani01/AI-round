import unittest

from helpers import CAFE_LIST, check_equal
from letterboard.wordlist import load_words, parse_words


class WordListTests(unittest.TestCase):
    def check_words(self, text, expected):
        check_equal(self, parse_words(text).words, expected, "words")

    def test_words_are_read_one_per_line_in_file_order(self):
        self.check_words("tea\nchai\neat\nmilk\n", ["tea", "chai", "eat", "milk"])

    def test_comments_and_blank_lines_are_ignored(self):
        self.check_words("# hot drinks\n\ntea # all day\n   \nchai\n", ["tea", "chai"])

    def test_words_are_trimmed_and_lowercased(self):
        self.check_words("  Tea\nCHAI  \n", ["tea", "chai"])

    def test_a_word_listed_twice_is_kept_at_its_first_place(self):
        self.check_words("tea\nchai\ntea\n", ["tea", "chai"])

    def test_a_repeat_with_other_capitals_is_dropped(self):
        self.check_words("Tea\nchai\ntea\nTEA\n", ["tea", "chai"])

    def test_a_repeat_with_spaces_around_it_is_dropped(self):
        self.check_words("tea\n  tea\ntea   # again\n", ["tea"])

    def test_words_the_tiles_cannot_show_are_skipped(self):
        words, skipped = parse_words("tea\nlatte\n7up\nchai\nlatte\n")
        check_equal(self, words, ["tea", "chai"], "words")
        check_equal(self, skipped, ["latte", "7up"], "skipped")

    def test_a_word_whose_letter_comes_back_later_is_skipped(self):
        words, skipped = parse_words("tea\ncocoa\n")
        check_equal(self, words, ["tea"], "words")
        check_equal(self, skipped, ["cocoa"], "skipped")

    def test_the_cafe_list_has_twelve_usable_words(self):
        words, skipped = load_words(CAFE_LIST)
        self.assertEqual(len(words), 12, "usable words in words/cafe.txt")
        check_equal(self, skipped, ["latte", "cocoa"], "skipped")


if __name__ == "__main__":
    unittest.main()
