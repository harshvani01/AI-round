import unittest

from helpers import FakeTransport, assert_close
from httpkit import FakeClock, HttpClient, Response, RetryPolicy, TokenBucket, TransportError


class HttpClientTests(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock()

    def client(self, script=(), limiter=None, policy=None):
        self.transport = FakeTransport(self.clock, script)
        return HttpClient(self.transport, self.clock, limiter=limiter, policy=policy)

    def test_get_formats_the_route_template_and_returns_the_response(self):
        client = self.client([Response(200, body={"id": 7})])
        response = client.get("/users/{id}/orders", id=7)
        self.assertEqual(response.status, 200)
        self.assertTrue(response.body == {"id": 7}, f"body={response.body!r}")
        call = self.transport.calls[0]
        self.assertTrue(
            (call.method, call.path) == ("GET", "/users/7/orders"),
            f"sent {call.method} {call.path}",
        )

    def test_post_sends_the_json_body_and_headers(self):
        client = self.client([Response(201)])
        client.post("/orders", json={"sku": "A1"}, headers={"X-Trace": "t1"})
        call = self.transport.calls[0]
        self.assertTrue(
            (call.method, call.path) == ("POST", "/orders"), f"sent {call.method} {call.path}"
        )
        self.assertTrue(call.json == {"sku": "A1"}, f"json={call.json!r}")
        self.assertTrue(call.headers == {"X-Trace": "t1"}, f"headers={call.headers!r}")

    def test_transient_failures_are_retried_with_backoff_on_the_clock(self):
        client = self.client([TransportError("reset"), Response(503), Response(200)])
        self.assertEqual(client.get("/ping").status, 200)
        assert_close(self, self.transport.times, [0.0, 0.5, 1.5], "call times")

    def test_transport_error_is_raised_when_the_retries_run_out(self):
        client = self.client([TransportError("down")] * 10, policy=RetryPolicy(max_retries=2))
        with self.assertRaises(TransportError):
            client.get("/ping")

    def test_requests_within_the_limiter_budget_are_not_delayed(self):
        client = self.client(limiter=TokenBucket(capacity=3, refill_per_sec=1, clock=self.clock))
        for _ in range(3):
            client.get("/ping")
        assert_close(self, self.transport.times, [0.0, 0.0, 0.0], "call times")
        assert_close(self, self.clock.sleeps, [], "sleeps")

    def test_a_blocked_request_waits_exactly_until_a_token_is_due(self):
        client = self.client(limiter=TokenBucket(capacity=2, refill_per_sec=4, clock=self.clock))
        for _ in range(3):
            client.get("/ping")
        assert_close(self, self.transport.times, [0.0, 0.0, 0.25], "call times")
        assert_close(self, self.clock.sleeps, [0.25], "sleeps")

    def test_every_retry_attempt_takes_a_limiter_token(self):
        limiter = TokenBucket(capacity=2, refill_per_sec=1, clock=self.clock)
        client = self.client([Response(503), Response(200)], limiter=limiter)
        client.get("/ping")
        self.assertEqual(len(self.transport.calls), 2)
        self.assertFalse(limiter.try_acquire(), "the retry did not go through the limiter")


if __name__ == "__main__":
    unittest.main()
