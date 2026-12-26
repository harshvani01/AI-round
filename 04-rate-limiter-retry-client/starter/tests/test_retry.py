import unittest

from helpers import FakeTransport, assert_close
from httpkit import FakeClock, Response, RetryPolicy, TransportError, call_with_retry, is_retryable


class RetryLoopTests(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock()

    def call(self, script, policy=None):
        transport = FakeTransport(self.clock, script)
        policy = policy if policy is not None else RetryPolicy()
        result = call_with_retry(lambda: transport.send("GET", "/x"), policy, self.clock)
        return result, transport

    def test_first_success_is_returned_without_sleeping(self):
        result, transport = self.call([Response(200, body="ok")])
        self.assertEqual(result.status, 200)
        self.assertEqual(len(transport.calls), 1)
        assert_close(self, self.clock.sleeps, [], "sleeps")

    def test_transient_failures_are_retried_until_one_succeeds(self):
        result, transport = self.call([Response(503), TransportError("reset"), Response(200)])
        self.assertEqual(result.status, 200)
        self.assertEqual(len(transport.calls), 3)
        assert_close(self, self.clock.sleeps, [0.5, 1.0], "sleeps")

    def test_every_retryable_status_is_retried(self):
        for status in (429, 500, 502, 503, 504):
            clock = FakeClock()
            transport = FakeTransport(clock, [Response(status), Response(200)])
            result = call_with_retry(lambda: transport.send("GET", "/x"), RetryPolicy(), clock)
            self.assertEqual(result.status, 200, f"status={status} was not retried")

    def test_success_and_redirect_statuses_are_returned_as_they_are(self):
        for status in (200, 201, 204, 301, 304):
            clock = FakeClock()
            transport = FakeTransport(clock, [Response(status), Response(200)])
            result = call_with_retry(lambda: transport.send("GET", "/x"), RetryPolicy(), clock)
            self.assertTrue(
                result.status == status and len(transport.calls) == 1,
                f"status={status}: got {result.status} after {len(transport.calls)} call(s)",
            )

    def test_backoff_doubles_with_every_retry_up_to_max_delay(self):
        policy = RetryPolicy(base_delay=0.5, max_delay=5.0)
        assert_close(self, [policy.backoff(i) for i in range(6)], [0.5, 1, 2, 4, 5, 5], "backoff")

    def test_exhausted_retries_raise_the_last_transport_error(self):
        error = TransportError("connection reset")
        with self.assertRaises(TransportError) as caught:
            self.call([error] * 10)
        self.assertIs(caught.exception, error)

    def test_unexpected_exceptions_propagate_without_a_retry(self):
        transport = FakeTransport(self.clock, [ValueError("bad payload"), Response(200)])
        with self.assertRaises(ValueError):
            call_with_retry(lambda: transport.send("GET", "/x"), RetryPolicy(), self.clock)
        self.assertEqual(len(transport.calls), 1)
        assert_close(self, self.clock.sleeps, [], "sleeps")

    def test_makes_one_initial_attempt_plus_max_retries_retries(self):
        policy = RetryPolicy(max_retries=3, base_delay=0.5)
        result, transport = self.call([Response(503)] * 10, policy)
        self.assertEqual(result.status, 503)
        self.assertEqual(len(transport.calls), 4, "max_retries=3 means 1 attempt + 3 retries")
        assert_close(self, self.clock.sleeps, [0.5, 1.0, 2.0], "sleeps")

        failing = FakeTransport(FakeClock(), [TransportError("down")] * 10)
        with self.assertRaises(TransportError):
            call_with_retry(lambda: failing.send("GET", "/x"), policy, failing.clock)
        self.assertEqual(len(failing.calls), 4, "max_retries=3 means 1 attempt + 3 retries")

    def test_zero_max_retries_makes_exactly_one_attempt(self):
        result, transport = self.call([Response(503), Response(200)], RetryPolicy(max_retries=0))
        self.assertIsNotNone(result, "call_with_retry returned None")
        self.assertEqual(result.status, 503)
        self.assertEqual(len(transport.calls), 1)
        assert_close(self, self.clock.sleeps, [], "sleeps")

    def test_client_errors_are_not_retried(self):
        for status in (400, 401, 403, 404, 409, 422, 501):
            clock = FakeClock()
            transport = FakeTransport(clock, [Response(status), Response(200)])
            result = call_with_retry(lambda: transport.send("GET", "/x"), RetryPolicy(), clock)
            self.assertTrue(
                result.status == status and len(transport.calls) == 1,
                f"status={status}: got {result.status} after {len(transport.calls)} call(s)",
            )

    def test_only_transient_failures_are_retryable(self):
        transient = {429, 500, 502, 503, 504}
        wrong = [s for s in range(100, 600) if is_retryable(Response(s)) != (s in transient)]
        self.assertTrue(not wrong, f"wrongly classified statuses (first 8): {wrong[:8]}")
        self.assertTrue(is_retryable(TransportError("down")))
        self.assertFalse(is_retryable(ValueError("bug")))


class RetryAfterTests(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock()

    def call(self, script, policy=None):
        transport = FakeTransport(self.clock, script)
        policy = policy if policy is not None else RetryPolicy()
        result = call_with_retry(lambda: transport.send("GET", "/x"), policy, self.clock)
        return result, transport

    def test_retry_after_replaces_the_backoff_delay(self):
        cases = [
            (429, {"Retry-After": "3"}, 3.0),
            (503, {"Retry-After": "2.5"}, 2.5),
            (503, {"retry-after": "4"}, 4.0),
            (429, {"RETRY-AFTER": "1"}, 1.0),
        ]
        for status, headers, want in cases:
            clock = FakeClock()
            transport = FakeTransport(clock, [Response(status, headers=headers), Response(200)])
            call_with_retry(lambda: transport.send("GET", "/x"), RetryPolicy(), clock)
            assert_close(self, clock.sleeps, [want], f"{status} {headers}")

    def test_retry_after_is_capped_at_max_delay(self):
        script = [Response(429, headers={"Retry-After": "120"}), Response(200)]
        self.call(script, RetryPolicy(max_delay=10.0))
        assert_close(self, self.clock.sleeps, [10.0], "sleeps")

    def test_a_retry_after_wait_still_counts_as_one_retry(self):
        script = [Response(503, headers={"Retry-After": "4"}), Response(503), Response(200)]
        result, _ = self.call(script)
        self.assertEqual(result.status, 200)
        assert_close(self, self.clock.sleeps, [4.0, 1.0], "sleeps")

    def test_retry_after_is_only_honoured_on_429_and_503(self):
        result, _ = self.call([Response(500, headers={"Retry-After": "9"}), Response(200)])
        self.assertEqual(result.status, 200)
        assert_close(self, self.clock.sleeps, [0.5], "sleeps")

    def test_unusable_retry_after_values_fall_back_to_the_backoff(self):
        for value in ("soon", "-5", "nan", "inf", ""):
            clock = FakeClock()
            transport = FakeTransport(clock, [Response(503, headers={"Retry-After": value}), Response(200)])
            call_with_retry(lambda: transport.send("GET", "/x"), RetryPolicy(), clock)
            assert_close(self, clock.sleeps, [0.5], f"Retry-After={value!r}")


if __name__ == "__main__":
    unittest.main()
