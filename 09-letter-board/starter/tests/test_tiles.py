import unittest

from letterboard.tiles import can_spell, clash, mask_of, tile_count


class MaskTests(unittest.TestCase):
    def test_every_letter_has_its_own_bit(self):
        self.assertEqual(mask_of("a"), 1)
        self.assertEqual(mask_of("c"), 4)
        self.assertEqual(mask_of("cab"), 7)
        self.assertEqual(mask_of("z"), 1 << 25)

    def test_a_repeated_letter_sets_its_bit_once(self):
        self.assertEqual(mask_of("banana"), mask_of("ban"))

    def test_characters_without_a_tile_are_rejected(self):
        for word in ("Tea", "7up", "ice cream", "caf\u00e9"):
            with self.assertRaises(ValueError, msg=f"mask_of({word!r})"):
                mask_of(word)


class TileCountTests(unittest.TestCase):
    def test_an_empty_set_has_no_tiles(self):
        self.assertEqual(tile_count(0), 0)

    def test_neighbours_in_the_alphabet_are_all_counted(self):
        self.assertEqual(tile_count(mask_of("ab")), 2)
        self.assertEqual(tile_count(mask_of("zyxwvutsrqponmlkjihgfedcba")), 26)

    def test_letters_missing_in_between_are_not_counted(self):
        self.assertEqual(tile_count(mask_of("ac")), 2, "tiles for the letters a and c")

    def test_a_single_letter_is_one_tile(self):
        for letter in "abcxyz":
            self.assertEqual(tile_count(mask_of(letter)), 1, f"tiles for the letter {letter}")


class CanSpellTests(unittest.TestCase):
    def test_a_word_with_different_letters_can_be_spelled(self):
        for word in ("a", "chai", "brownie"):
            self.assertTrue(can_spell(word), f"every letter of {word!r} occurs once")

    def test_a_word_with_a_double_letter_cannot_be_spelled(self):
        for word in ("latte", "coffee"):
            self.assertFalse(can_spell(word), f"{word!r} needs a tile twice")

    def test_a_word_whose_letter_comes_back_later_cannot_be_spelled(self):
        for word in ("cocoa", "toast", "scones"):
            self.assertFalse(can_spell(word), f"{word!r} needs a tile twice")

    def test_only_words_of_the_letters_a_to_z_can_be_spelled(self):
        for word in ("", "Tea", "7up", "ice cream", "caf\u00e9"):
            self.assertFalse(can_spell(word), f"there are no tiles for {word!r}")


class ClashTests(unittest.TestCase):
    def test_words_that_share_a_letter_clash(self):
        self.assertTrue(clash("tea", "jet"))
        self.assertTrue(clash("milk", "whisk"))

    def test_words_without_a_shared_letter_do_not_clash(self):
        self.assertFalse(clash("tea", "fog"))


if __name__ == "__main__":
    unittest.main()
