import unittest

from helpers import as_tuples, adjacency, make_graph, random_world, reference_recommend
from social.graph import UnknownUserError
from social.recommender import recommend


def names(suggestions):
    return [s.user_id for s in suggestions]


class RecommendTests(unittest.TestCase):
    def setUp(self):
        # ana - ben, ana - cat, ben - dan, cat - dan, cat - eve, dan - fay
        self.graph = make_graph(
            [("ana", "ben"), ("ana", "cat"), ("ben", "dan"), ("cat", "dan"), ("cat", "eve"), ("dan", "fay")]
        )

    def test_ranks_candidates_by_number_of_mutual_friends(self):
        result = recommend(self.graph, "ana", k=5)
        self.assertEqual(names(result), ["dan", "eve"])
        self.assertEqual([s.mutual_count for s in result], [2, 1])

    def test_reports_the_mutual_friends_in_sorted_order(self):
        result = recommend(self.graph, "ana")
        self.assertEqual(result[0].mutual_friends, ("ben", "cat"))
        self.assertEqual(result[1].mutual_friends, ("cat",))

    def test_people_three_hops_away_are_not_suggested(self):
        self.assertNotIn("fay", names(recommend(self.graph, "ana", k=10)))

    def test_ties_are_broken_by_user_id(self):
        graph = make_graph([("me", "a"), ("a", "zed"), ("a", "amy"), ("a", "bob")])
        self.assertEqual(names(recommend(graph, "me", k=3)), ["amy", "bob", "zed"])

    def test_never_suggests_the_user_or_their_friends(self):
        graph = make_graph([("me", "a"), ("me", "b"), ("a", "b"), ("a", "c")])
        result = names(recommend(graph, "me", k=10))
        self.assertEqual(result, ["c"])

    def test_never_suggests_users_blocked_in_either_direction(self):
        graph = make_graph(
            [("me", "a"), ("a", "x"), ("a", "y"), ("a", "z")],
            blocks=[("me", "x"), ("y", "me")],
        )
        self.assertEqual(names(recommend(graph, "me", k=10)), ["z"])

    def test_a_candidate_needs_at_least_one_mutual_friend(self):
        graph = make_graph([("me", "a"), ("lonely", "stranger")])
        self.assertEqual(recommend(graph, "me"), [])

    def test_returns_at_most_k_suggestions(self):
        graph = make_graph([("me", "a")] + [("a", f"c{i}") for i in range(10)])
        self.assertEqual(len(recommend(graph, "me", k=4)), 4)
        self.assertEqual(len(recommend(graph, "me")), 5)

    def test_k_zero_returns_an_empty_list(self):
        self.assertEqual(recommend(self.graph, "ana", k=0), [])

    def test_negative_k_is_rejected(self):
        with self.assertRaises(ValueError):
            recommend(self.graph, "ana", k=-1)

    def test_unknown_user_raises(self):
        with self.assertRaises(UnknownUserError):
            recommend(self.graph, "ghost")

    def test_user_without_friends_gets_no_suggestions(self):
        graph = make_graph([("ana", "ben")], users=["loner"])
        self.assertEqual(recommend(graph, "loner"), [])

    def test_does_not_modify_the_graph(self):
        before = {u: self.graph.friends_of(u) for u in self.graph.users()}
        recommend(self.graph, "ana")
        after = {u: self.graph.friends_of(u) for u in self.graph.users()}
        self.assertEqual(before, after)

    def test_matches_a_brute_force_reference_on_random_graphs(self):
        for seed in range(60):
            edges, blocks, users = random_world(seed)
            graph = make_graph(edges, blocks, users)
            adj = adjacency(edges, users)
            blocked = set(blocks)
            for user in users:
                for k in (3, 50):
                    self.assertEqual(
                        as_tuples(recommend(graph, user, k)),
                        reference_recommend(adj, blocked, user, k),
                        f"seed={seed} user={user} k={k}",
                    )


if __name__ == "__main__":
    unittest.main()
