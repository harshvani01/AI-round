import unittest

from helpers import (
    ARROW_STEPS,
    assert_same_cells,
    assert_same_picture,
    check_solves,
    neighbors_of,
    parse_fails,
    solve_text,
    text_of,
)
from maze import Maze, render_with_path

ARROWS = "^v<>"


def field(glyph):
    """A 3x3 field with the one-way tile in the middle."""
    return text_of(["S..", f".{glyph}.", "..X"])


class OneWayTileTests(unittest.TestCase):
    def test_all_four_arrows_can_be_parsed(self):
        for glyph in ARROWS:
            maze = Maze.parse(field(glyph))
            self.assertTrue(maze.rows[1][1] == glyph, f"{glyph!r} did not survive parsing")

    def test_look_alike_arrows_are_still_rejected(self):
        for glyph in "V/\\-|=":
            self.assertTrue(parse_fails(field(glyph)), f"glyph {glyph!r} was accepted")

    def test_a_tile_can_only_be_left_along_its_arrow(self):
        for glyph in ARROWS:
            label = f"tile {glyph!r}"
            maze = Maze.parse(field(glyph))
            dr, dc = ARROW_STEPS[glyph]
            found = neighbors_of(self, maze, (1, 1), label)
            assert_same_cells(self, found, [(1 + dr, 1 + dc)], label)

    def test_a_tile_can_be_entered_from_every_side(self):
        for glyph in ARROWS:
            maze = Maze.parse(field(glyph))
            for side in [(0, 1), (2, 1), (1, 0), (1, 2)]:
                label = f"tile {glyph!r} from {side}"
                self.assertIn((1, 1), neighbors_of(self, maze, side, label), label)

    def test_a_tile_facing_a_wall_or_the_edge_is_a_dead_end(self):
        cases = {
            "wall ahead": (["S>#X"], (0, 1)),
            "east edge ahead": (["SX>"], (0, 2)),
            "west edge ahead": (["<SX"], (0, 0)),
            "north edge ahead": (["^S", "X."], (0, 0)),
        }
        for label, (rows, tile) in cases.items():
            maze = Maze.parse(text_of(rows))
            assert_same_cells(self, neighbors_of(self, maze, tile, label), [], label)


class RoutesOverOneWayTilesTests(unittest.TestCase):
    def test_arrows_chain_into_a_turn(self):
        rows = ["######", "#S>>v#", "####v#", "####X#", "######"]
        check_solves(self, text_of(rows), 5)

    def test_route_detours_around_a_wrong_way_tile(self):
        rows = ["#######", "#S.<.X#", "#.###.#", "#.....#", "#######"]
        check_solves(self, text_of(rows), 8)

    def test_exit_behind_a_wrong_way_tile_is_unreachable(self):
        check_solves(self, text_of(["######", "#S<.X#", "######"]), None)

    def test_route_drawing_keeps_arrows_visible(self):
        text = text_of(["#######", "#S.>.X#", "#######"])
        route = solve_text(self, text)
        self.assertIsNotNone(route, "solve found no route")
        picture = render_with_path(Maze.parse(text), route)
        assert_same_picture(self, picture, text_of(["#######", "#S*>*X#", "#######"]))


if __name__ == "__main__":
    unittest.main()
