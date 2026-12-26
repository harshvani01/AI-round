import unittest

from helpers import FakeTransport, assert_close
from httpkit import FakeClock, HttpClient, Limit, RateLimitExceeded, Response, TokenBucket


class PerEndpointLimitTests(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock()
        self.transport = FakeTransport(self.clock)

    def make_client(self, **kwargs):
        return HttpClient(self.transport, self.clock, **kwargs)

    def test_each_method_and_route_has_its_own_budget(self):
        client = self.make_client(
            limits={"GET /search": Limit(2, per=1.0), "POST /orders": Limit(1, per=1.0)},
            max_wait=0,
        )
        client.get("/search")
        client.get("/search")
        client.post("/orders")
        with self.assertRaises(RateLimitExceeded, msg="third GET /search"):
            client.get("/search")
        with self.assertRaises(RateLimitExceeded, msg="second POST /orders"):
            client.post("/orders")
        self.assertEqual(len(self.transport.calls), 3)

    def test_path_parameters_share_the_budget_of_their_route(self):
        client = self.make_client(limits={"GET /users/{id}": Limit(3, per=1.0)}, max_wait=0)
        for user_id in (1, 2, 3):
            client.get("/users/{id}", id=user_id)
        with self.assertRaises(RateLimitExceeded):
            client.get("/users/{id}", id=4)
        paths = [call.path for call in self.transport.calls]
        self.assertTrue(paths == ["/users/1", "/users/2", "/users/3"], f"sent {paths}")

    def test_the_default_limit_gives_every_unlisted_endpoint_its_own_budget(self):
        client = self.make_client(
            limits={"GET /search": Limit(5, per=1.0)},
            default_limit=Limit(1, per=1.0),
            max_wait=0,
        )
        client.get("/a")
        client.get("/b")
        client.post("/a")
        for method, route in (("GET", "/a"), ("GET", "/b"), ("POST", "/a")):
            with self.assertRaises(RateLimitExceeded, msg=f"{method} {route}"):
                client.request(method, route)
        for _ in range(5):
            client.get("/search")

    def test_endpoints_without_a_limit_are_not_throttled(self):
        client = self.make_client(limits={"GET /search": Limit(1, per=1.0)}, max_wait=0)
        for _ in range(50):
            client.get("/health")
        self.assertEqual(len(self.transport.calls), 50)
        assert_close(self, self.clock.sleeps, [], "sleeps")

    def test_an_empty_budget_blocks_until_the_next_token_is_due(self):
        client = self.make_client(limits={"GET /search": Limit(5, per=1.0)})
        for _ in range(6):
            client.get("/search")
        assert_close(self, self.transport.times, [0.0] * 5 + [0.2], "call times")
        assert_close(self, self.clock.sleeps, [0.2], "sleeps")

    def test_a_retry_goes_through_the_endpoint_limit_again(self):
        self.transport.script = [Response(503), Response(200)]
        client = self.make_client(limits={"GET /search": Limit(1, per=1.0)})
        self.assertEqual(client.get("/search").status, 200)
        assert_close(self, self.transport.times, [0.0, 1.0], "call times")

    def test_the_global_limiter_and_the_endpoint_limit_both_apply(self):
        limiter = TokenBucket(capacity=2, refill_per_sec=1, clock=self.clock)
        client = self.make_client(limiter=limiter, limits={"GET /fast": Limit(10, per=1.0)})
        for _ in range(3):
            client.get("/fast")
        assert_close(self, self.transport.times, [0.0, 0.0, 1.0], "call times")

    def test_a_wait_beyond_max_wait_raises_without_sending_or_spending_tokens(self):
        limiter = TokenBucket(capacity=10, refill_per_sec=10, clock=self.clock)
        client = self.make_client(
            limiter=limiter, limits={"GET /slow": Limit(1, per=10.0)}, max_wait=2.0
        )
        client.get("/slow")
        with self.assertRaises(RateLimitExceeded) as caught:
            client.get("/slow")
        self.assertAlmostEqual(caught.exception.retry_after, 10.0, places=6)
        self.assertEqual(len(self.transport.calls), 1)
        assert_close(self, self.clock.sleeps, [], "sleeps")
        self.assertTrue(limiter.try_acquire(9), "the rejected request still spent a global token")


if __name__ == "__main__":
    unittest.main()
