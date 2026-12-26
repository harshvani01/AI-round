import unittest

from helpers import (
    assert_same_route,
    bordered,
    check_route,
    check_solves,
    check_steps,
    open_cells,
    open_grid,
    plain_reachable,
    random_open_maze,
    solve_maze,
    solve_text,
    text_of,
)
from maze import Maze

# Expected moves for random_open_maze(seed), seeds 0 to 39; None means the exit is unreachable.
OPEN_MOVES = (
    3, 2, 2, 2, 5, 2, 5, None, 2, 2, None, None, None, 8, 6, 3, 5, 3, 11, None, 7, 4, 9, 10,
    None, None, 5, 4, 6, 4, 7, 3, 7, 6, None, 5, 6, 9, 2, 8,
)


class RouteTests(unittest.TestCase):
    def test_route_runs_from_start_to_exit(self):
        text = text_of(["######", "#S..X#", "######"])
        route = solve_text(self, text)
        check_route(self, text, route, moves=3)

    def test_route_takes_the_shorter_way_round(self):
        text = text_of(["#######", "#.....#", "#S###X#", "#.###.#", "#.....#", "#######"])
        route = solve_text(self, text)
        want = [(2, 1), (1, 1), (1, 2), (1, 3), (1, 4), (1, 5), (2, 5)]
        assert_same_route(self, route, want)

    def test_exit_next_to_the_start_is_one_move_away(self):
        check_solves(self, text_of(["####", "#SX#", "####"]), 1)

    def test_far_corner_of_an_open_field(self):
        check_solves(self, open_grid(6, 8), 12)

    def test_random_open_mazes(self):
        for seed, moves in enumerate(OPEN_MOVES):
            check_solves(self, random_open_maze(seed), moves, label=f"seed={seed}")


class UnreachableExitTests(unittest.TestCase):
    def test_no_route_when_the_exit_is_walled_off(self):
        text = text_of(["#######", "#S..#.#", "#...#X#", "#######"])
        check_solves(self, text, None)

    def test_no_route_when_the_start_is_walled_in(self):
        check_solves(self, text_of(["#####", "#S#X#", "#####"]), None)


class BorderedMazeTests(unittest.TestCase):
    def mazes(self):
        return [(seed, bordered(random_open_maze(seed))) for seed in range(60)]

    def test_a_route_exists_exactly_when_the_exit_is_reachable(self):
        for seed, text in self.mazes():
            route = solve_text(self, text, label=f"seed={seed}")
            reachable = plain_reachable(text)
            self.assertTrue(
                (route is not None) == reachable,
                f"seed={seed}: exit reachable={reachable} but solve returned "
                f"{'None' if route is None else 'a route'}",
            )

    def test_route_steps_stay_on_open_cells(self):
        for seed, text in self.mazes():
            route = solve_text(self, text, label=f"seed={seed}")
            if route is not None:
                check_steps(self, text, route, label=f"seed={seed}")


class SearchTests(unittest.TestCase):
    def test_each_cell_is_expanded_at_most_once(self):
        text = bordered(open_grid(8, 10))
        cells = open_cells(text)
        solve_text(self, text, budget=cells, label=f"{cells} open cells")

    def test_solve_leaves_the_maze_untouched(self):
        text = text_of(["#####", "#S..#", "#.#X#", "#####"])
        before = list(Maze.parse(text).rows)
        maze, _ = solve_maze(self, text)
        self.assertTrue(list(maze.rows) == before, "solve changed maze.rows")


if __name__ == "__main__":
    unittest.main()
