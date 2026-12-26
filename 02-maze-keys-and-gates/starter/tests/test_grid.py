import unittest

from helpers import assert_same_cells, neighbors_of, open_grid, parse_fails, text_of
from maze import BudgetExceeded, Maze


class ParsingTests(unittest.TestCase):
    def test_parse_reads_size_start_and_exit(self):
        maze = Maze.parse(text_of(["#####", "#S.X#", "#####"]))
        self.assertEqual(maze.height, 3)
        self.assertEqual(maze.width, 5)
        self.assertTrue(maze.start == (1, 1), f"start is {maze.start}, expected (1, 1)")
        self.assertTrue(maze.exit == (1, 3), f"exit is {maze.exit}, expected (1, 3)")

    def test_parse_accepts_a_trailing_newline(self):
        maze = Maze.parse("#####\n#S.X#\n#####\n")
        self.assertEqual(maze.height, 3)
        self.assertEqual(maze.width, 5)

    def test_parse_rejects_ragged_rows(self):
        self.assertTrue(parse_fails("#####\n#S.X\n#####"), "a short row was accepted")
        self.assertTrue(parse_fails("####\n#S.X#\n####"), "a long row was accepted")

    def test_parse_needs_exactly_one_start(self):
        cases = {"no start": "#..X#", "two starts": "#S.SX#"}
        for label, text in cases.items():
            self.assertTrue(parse_fails(text), f"{label} was accepted")

    def test_parse_needs_exactly_one_exit(self):
        cases = {"no exit": "#S..#", "two exits": "#SXX#"}
        for label, text in cases.items():
            self.assertTrue(parse_fails(text), f"{label} was accepted")

    def test_parse_rejects_unknown_glyphs(self):
        for glyph in "?@1 ":
            self.assertTrue(parse_fails(f"#S{glyph}X#"), f"glyph {glyph!r} was accepted")

    def test_parse_rejects_empty_text(self):
        self.assertTrue(parse_fails(""), "empty text was accepted")
        self.assertTrue(parse_fails("\n"), "a blank line was accepted")


class BoundsTests(unittest.TestCase):
    def setUp(self):
        self.maze = Maze.parse(open_grid(3, 4))

    def test_every_cell_inside_the_grid_is_in_bounds(self):
        for r in range(3):
            for c in range(4):
                self.assertTrue(self.maze.in_bounds((r, c)), f"{(r, c)} is inside the grid")

    def test_cells_past_the_edge_are_out_of_bounds(self):
        for pos in [(-1, 0), (0, -1), (3, 0), (0, 4), (3, 4), (-1, -1), (7, 2), (1, 9)]:
            self.assertFalse(self.maze.in_bounds(pos), f"{pos} is outside the grid")


class NeighborTests(unittest.TestCase):
    def test_an_open_cell_has_four_neighbors(self):
        maze = Maze.parse(open_grid(3, 3))
        assert_same_cells(self, maze.neighbors((1, 1)), [(0, 1), (2, 1), (1, 0), (1, 2)])

    def test_neighbors_skip_walls(self):
        maze = Maze.parse(text_of(["...", "#S#", ".X."]))
        assert_same_cells(self, maze.neighbors((1, 1)), [(0, 1), (2, 1)])

    def test_start_and_exit_can_be_walked_on(self):
        maze = Maze.parse(text_of(["#####", "#S.X#", "#####"]))
        assert_same_cells(self, maze.neighbors((1, 2)), [(1, 1), (1, 3)])

    def test_neighbors_never_leave_the_grid(self):
        maze = Maze.parse(open_grid(3, 4))
        corners = {
            (0, 0): [(1, 0), (0, 1)],
            (0, 3): [(1, 3), (0, 2)],
            (2, 0): [(1, 0), (2, 1)],
            (2, 3): [(1, 3), (2, 2)],
        }
        for corner, want in corners.items():
            assert_same_cells(self, neighbors_of(self, maze, corner), want, f"corner {corner}")

    def test_neighbors_counts_expansions_and_enforces_the_budget(self):
        maze = Maze.parse(open_grid(3, 3), expansion_budget=2)
        maze.neighbors((1, 1))
        maze.neighbors((1, 1))
        self.assertEqual(maze.expansions, 2)
        with self.assertRaises(BudgetExceeded):
            maze.neighbors((1, 1))


if __name__ == "__main__":
    unittest.main()
