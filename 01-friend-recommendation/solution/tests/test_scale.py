import unittest

from helpers import as_tuples, build_large_world, reference_recommend
from social.recommender import recommend

SLACK = 5  # round trips allowed beyond "one per friend"


class LargeGraphTests(unittest.TestCase):
    """30k users, ~12 friends each, plus three 'celebrity' hubs with 2,500 friends.

    Every ``friends_of`` call is a round trip to the graph store.  A query may use
    roughly one round trip per friend of the user (plus a little slack); anything
    that walks the whole user list blows the budget immediately.
    """

    @classmethod
    def setUpClass(cls):
        cls.world = build_large_world()

    def check(self, user, k=10):
        world = self.world
        world.graph.start_metering(budget=len(world.adj[user]) + SLACK)
        got = as_tuples(recommend(world.graph, user, k))
        expected = reference_recommend(world.adj, world.blocks, user, k)
        label = f"user={user} k={k}"
        self.assertEqual(len(got), len(expected), label)
        for position, (actual, wanted) in enumerate(zip(got, expected)):
            self.assertEqual(actual, wanted, f"{label} position={position}")

    def test_a_celebrity_query_needs_about_one_round_trip_per_friend(self):
        for hub in ("hub1", "hub2", "hub3"):
            self.check(hub)

    def test_ordinary_queries_cost_only_as_much_as_the_users_own_friend_count(self):
        for user in ("u00000", "u00042", "u01234", "u09999", "u15000", "u20001", "u29999"):
            self.check(user)

    def test_large_k_on_a_celebrity_is_still_correct(self):
        self.check("hub2", k=1_000)


if __name__ == "__main__":
    unittest.main()
