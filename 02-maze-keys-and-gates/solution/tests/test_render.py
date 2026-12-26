import unittest

from helpers import assert_same_picture, solve_text, text_of
from maze import Maze, render_with_path

GOLDEN = [
    "#########",
    "#S..#...#",
    "#.#.#.#.#",
    "#.#...#.#",
    "#.#####X#",
    "#.......#",
    "#########",
]
GOLDEN_SOLVED = [
    "#########",
    "#S..#...#",
    "#*#.#.#.#",
    "#*#...#.#",
    "#*#####X#",
    "#*******#",
    "#########",
]


class RenderTests(unittest.TestCase):
    def test_empty_route_draws_the_maze_unchanged(self):
        maze = Maze.parse(text_of(GOLDEN))
        assert_same_picture(self, render_with_path(maze, []), text_of(GOLDEN))

    def test_cells_between_start_and_exit_are_marked(self):
        maze = Maze.parse(text_of(["#######", "#S...X#", "#######"]))
        picture = render_with_path(maze, [(1, 2), (1, 3), (1, 4)])
        assert_same_picture(self, picture, text_of(["#######", "#S***X#", "#######"]))

    def test_start_and_exit_stay_visible_under_the_route(self):
        maze = Maze.parse(text_of(["######", "#S..X#", "######"]))
        picture = render_with_path(maze, [(1, 1), (1, 2), (1, 3), (1, 4)])
        assert_same_picture(self, picture, text_of(["######", "#S**X#", "######"]))

    def test_rendering_does_not_modify_the_maze(self):
        maze = Maze.parse(text_of(GOLDEN))
        render_with_path(maze, [(5, 1), (5, 2), (5, 3)])
        self.assertTrue(maze.rows == GOLDEN, "render_with_path changed maze.rows")

    def test_picture_has_one_row_per_maze_row_and_no_trailing_newline(self):
        maze = Maze.parse(text_of(GOLDEN))
        picture = render_with_path(maze, [(5, 1)])
        self.assertEqual(len(picture.split("\n")), len(GOLDEN))
        self.assertFalse(picture.endswith("\n"), "the picture ends with a newline")

    def test_solved_maze_matches_the_golden_picture(self):
        route = solve_text(self, text_of(GOLDEN))
        self.assertIsNotNone(route, "solve found no route")
        picture = render_with_path(Maze.parse(text_of(GOLDEN)), route)
        assert_same_picture(self, picture, text_of(GOLDEN_SOLVED))


if __name__ == "__main__":
    unittest.main()
