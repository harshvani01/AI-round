import unittest

from helpers import check_solves, gauntlet, open_grid, serpentine

GAUNTLET_BUDGET = 40_000
GAUNTLET_MOVES = ((0, 502), (1, 488), (2, 512))


class ScaleTests(unittest.TestCase):
    def test_gauntlet_mazes_are_solved_within_budget(self):
        for seed, moves in GAUNTLET_MOVES:
            check_solves(self, gauntlet(seed), moves, GAUNTLET_BUDGET, f"seed={seed}")

    def test_large_open_field(self):
        check_solves(self, open_grid(300, 300), 598, budget=200_000)

    def test_long_winding_corridor(self):
        check_solves(self, serpentine(99, 99), 4998, budget=12_000)


if __name__ == "__main__":
    unittest.main()
