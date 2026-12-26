import unittest

from helpers import make_graph
from social.graph import UnknownUserError
from social.recommender import mutual_friend_count


class MutualFriendCountTests(unittest.TestCase):
    def test_counts_only_the_friends_two_users_share(self):
        graph = make_graph([("ana", "cat"), ("ana", "dan"), ("ben", "dan"), ("ben", "eve")])
        self.assertEqual(mutual_friend_count(graph, "ana", "ben"), 1)

    def test_users_with_nothing_in_common_score_zero(self):
        graph = make_graph([("ana", "cat"), ("ben", "dan")])
        self.assertEqual(mutual_friend_count(graph, "ana", "ben"), 0)

    def test_two_friends_are_not_mutual_friends_of_each_other(self):
        graph = make_graph([("ana", "ben")])
        self.assertEqual(mutual_friend_count(graph, "ana", "ben"), 0)

    def test_several_shared_friends_are_all_counted(self):
        graph = make_graph([("ana", "x"), ("ana", "y"), ("ana", "z"), ("ben", "x"), ("ben", "y")])
        self.assertEqual(mutual_friend_count(graph, "ana", "ben"), 2)

    def test_the_count_is_symmetric(self):
        graph = make_graph([("ana", "x"), ("ana", "y"), ("ben", "y"), ("ben", "z")])
        self.assertEqual(
            mutual_friend_count(graph, "ana", "ben"),
            mutual_friend_count(graph, "ben", "ana"),
        )

    def test_unknown_user_raises(self):
        graph = make_graph(users=["ana"])
        with self.assertRaises(UnknownUserError):
            mutual_friend_count(graph, "ana", "ghost")


if __name__ == "__main__":
    unittest.main()
