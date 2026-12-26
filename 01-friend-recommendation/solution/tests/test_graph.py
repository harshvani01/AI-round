import unittest

from helpers import make_graph
from social.graph import RoundTripBudgetExceeded, SocialGraph, UnknownUserError


class SocialGraphTests(unittest.TestCase):
    def test_friendship_is_visible_from_both_sides(self):
        graph = make_graph([("ana", "ben")])
        self.assertEqual(graph.friends_of("ana"), frozenset({"ben"}), "ana should see ben")
        self.assertEqual(graph.friends_of("ben"), frozenset({"ana"}), "ben should see ana")

    def test_friends_of_unknown_user_raises(self):
        with self.assertRaises(UnknownUserError):
            SocialGraph().friends_of("ghost")

    def test_befriending_an_unknown_user_raises(self):
        graph = make_graph(users=["ana"])
        with self.assertRaises(UnknownUserError):
            graph.add_friendship("ana", "ghost")

    def test_a_user_cannot_befriend_themselves(self):
        graph = make_graph(users=["ana"])
        with self.assertRaises(ValueError):
            graph.add_friendship("ana", "ana")

    def test_adding_the_same_friendship_twice_changes_nothing(self):
        graph = make_graph([("ana", "ben")])
        graph.add_friendship("ana", "ben")
        graph.add_friendship("ben", "ana")
        self.assertEqual(graph.friends_of("ana"), frozenset({"ben"}))
        self.assertEqual(graph.friends_of("ben"), frozenset({"ana"}))

    def test_friends_of_returns_a_snapshot(self):
        graph = make_graph([("ana", "ben")], users=["cat"])
        snapshot = graph.friends_of("ana")
        graph.add_friendship("ana", "cat")
        self.assertEqual(snapshot, frozenset({"ben"}))

    def test_blocks_are_directional(self):
        graph = make_graph(users=["ana", "ben"], blocks=[("ana", "ben")])
        self.assertTrue(graph.has_blocked("ana", "ben"))
        self.assertFalse(graph.has_blocked("ben", "ana"))

    def test_users_are_listed_in_sorted_order(self):
        graph = make_graph(users=["cat", "ana", "ben"])
        self.assertEqual(graph.users(), ["ana", "ben", "cat"])

    def test_every_friends_of_call_is_one_round_trip(self):
        graph = make_graph([("ana", "ben")])
        graph.start_metering()
        graph.friends_of("ana")
        graph.friends_of("ben")
        self.assertEqual(graph.round_trips, 2)

    def test_exceeding_the_round_trip_budget_raises(self):
        graph = make_graph([("ana", "ben")])
        graph.start_metering(budget=2)
        graph.friends_of("ana")
        graph.friends_of("ben")
        with self.assertRaises(RoundTripBudgetExceeded):
            graph.friends_of("ana")


if __name__ == "__main__":
    unittest.main()
