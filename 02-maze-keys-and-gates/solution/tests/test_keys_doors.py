import unittest

from helpers import (
    assert_same_picture,
    check_solves,
    parse_fails,
    random_small_maze,
    solve_text,
    text_of,
)
from maze import Maze, render_with_path

# Expected moves for random_small_maze(seed), listed from the shortest route to the longest;
# None means the exit is unreachable.
SMALL_MAZES = (
    (1, None), (12, None), (18, None), (23, None), (24, None), (25, None), (272, 5), (1430, 6),
    (1776, 6), (2353, 6), (3137, 6), (565, 7), (263, 8), (619, 9), (864, 9), (1514, 9),
    (1823, 9), (1893, 9), (2152, 9), (914, 10), (1751, 10), (2065, 10), (275, 11), (1686, 11),
    (3484, 11), (2139, 12), (2504, 12), (1989, 13), (3240, 13), (2403, 14), (2965, 14),
    (64, 15), (455, 15), (1992, 15), (1507, 17), (1740, 17),
)


class DoorTests(unittest.TestCase):
    def test_door_opens_once_its_key_is_picked_up(self):
        check_solves(self, text_of(["#S.a.A.X#"]), 6)

    def test_key_in_a_dead_end_branch(self):
        rows = ["#########", "#S...A.X#", "###.#####", "###a#####", "#########"]
        check_solves(self, text_of(rows), 10)

    def test_fetching_the_key_beats_the_long_way_round(self):
        rows = [
            "#############",
            "#S...A.....X#",
            "#.#a#######.#",
            "#.#########.#",
            "#...........#",
            "#############",
        ]
        check_solves(self, text_of(rows), 12)

    def test_door_stays_shut_without_its_matching_key(self):
        cases = {"no key at all": "#S.A.X#", "key of another door": "#S.a.B.X#"}
        for label, row in cases.items():
            check_solves(self, text_of([row]), None, label=label)

    def test_key_behind_its_own_door_is_out_of_reach(self):
        cases = {"key just past the door": "#S.A.a.X#", "keys in a cycle": "#S.B.a.A.b.X#"}
        for label, row in cases.items():
            check_solves(self, text_of([row]), None, label=label)

    def test_key_works_the_moment_it_is_picked_up(self):
        check_solves(self, text_of(["#S.aA.X#"]), 5)

    def test_keys_are_not_used_up_by_doors(self):
        rows = ["###########", "#X.B.S.A.b#", "#####a#####", "###########"]
        check_solves(self, text_of(rows), 14)

    def test_keys_for_two_doors_in_a_row(self):
        rows = ["###########", "#S.a.A.B.X#", "######b####", "###########"]
        check_solves(self, text_of(rows), 10)

    def test_one_way_tile_on_the_way_to_a_door(self):
        rows = ["############", "#S.>A.....X#", "#.##########", "#a##########", "############"]
        check_solves(self, text_of(rows), 13)

    def test_each_door_needs_its_own_key(self):
        cases = {
            "all six keys": ("#S.f.e.d.c.b.a.A.B.C.D.E.F.X#", 26),
            "key f is missing": ("#S.e.d.c.b.a.A.B.C.D.E.F.X#", None),
        }
        for label, (row, moves) in cases.items():
            check_solves(self, text_of([row]), moves, label=label)

    def test_random_mazes_with_keys_doors_and_arrows(self):
        for seed, moves in SMALL_MAZES:
            check_solves(self, random_small_maze(seed), moves, label=f"seed={seed}")

    def test_route_drawing_keeps_keys_and_doors_visible(self):
        text = text_of(["#S.a.A.X#"])
        route = solve_text(self, text)
        self.assertIsNotNone(route, "solve found no route")
        picture = render_with_path(Maze.parse(text), route)
        assert_same_picture(self, picture, "#S*a*A*X#")

    def test_there_are_only_six_key_letters(self):
        for glyph in "gGzZ":
            self.assertTrue(parse_fails(f"#S{glyph}X#"), f"glyph {glyph!r} was accepted")


if __name__ == "__main__":
    unittest.main()
