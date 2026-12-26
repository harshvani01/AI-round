import unittest

from helpers import make_graph
from social.recommender import is_valid_suggestion


class IsValidSuggestionTests(unittest.TestCase):
    def test_rejects_the_user_themselves(self):
        graph = make_graph(users=["ana"])
        self.assertFalse(is_valid_suggestion(graph, "ana", "ana"))

    def test_rejects_a_candidate_that_does_not_exist(self):
        graph = make_graph(users=["ana"])
        self.assertFalse(is_valid_suggestion(graph, "ana", "ghost"))

    def test_rejects_someone_who_is_already_a_friend(self):
        graph = make_graph([("ana", "ben")])
        self.assertFalse(is_valid_suggestion(graph, "ana", "ben"))

    def test_rejects_a_friend_who_befriended_the_user_first(self):
        graph = make_graph([("ben", "ana")])
        self.assertFalse(is_valid_suggestion(graph, "ana", "ben"))

    def test_rejects_a_candidate_the_user_has_blocked(self):
        graph = make_graph(users=["ana", "cat"], blocks=[("ana", "cat")])
        self.assertFalse(is_valid_suggestion(graph, "ana", "cat"))

    def test_rejects_a_candidate_who_has_blocked_the_user(self):
        graph = make_graph(users=["ana", "cat"], blocks=[("cat", "ana")])
        self.assertFalse(is_valid_suggestion(graph, "ana", "cat"))

    def test_accepts_a_friend_of_a_friend(self):
        graph = make_graph([("ana", "ben"), ("ben", "cat")])
        self.assertTrue(is_valid_suggestion(graph, "ana", "cat"))

    def test_accepts_a_complete_stranger(self):
        graph = make_graph(users=["ana", "zoe"])
        self.assertTrue(is_valid_suggestion(graph, "ana", "zoe"))


if __name__ == "__main__":
    unittest.main()
