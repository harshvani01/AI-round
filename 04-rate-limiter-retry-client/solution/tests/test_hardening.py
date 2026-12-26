import random
import unittest

from helpers import FakeTransport, assert_close, drain
from httpkit import (
    BucketRegistry,
    FakeClock,
    Limit,
    Response,
    RetryPolicy,
    TokenBucket,
    call_with_retry,
)


class JitterTests(unittest.TestCase):
    def test_full_jitter_spreads_delays_over_zero_to_the_capped_backoff(self):
        policy = RetryPolicy(base_delay=1.0, max_delay=8.0, jitter=True, rng=random.Random(3))
        for attempt in range(10):
            ceiling = min(8.0, 2.0 ** attempt)
            draws = [policy.backoff(attempt) for _ in range(100)]
            self.assertTrue(
                all(0.0 <= d <= ceiling for d in draws),
                f"attempt={attempt}: a delay fell outside [0, {ceiling}]",
            )
            below_half = sum(1 for d in draws if d < ceiling / 2)
            self.assertTrue(
                30 <= below_half <= 70,
                f"attempt={attempt}: {below_half}/100 delays are below {ceiling / 2}, "
                "expected an even spread over [0, ceiling]",
            )

    def test_seeded_jitter_is_reproducible_through_call_with_retry(self):
        def sleeps_for(seed):
            clock = FakeClock()
            transport = FakeTransport(clock, [Response(503)] * 3 + [Response(200)])
            policy = RetryPolicy(base_delay=1.0, max_delay=3.0, jitter=True, rng=random.Random(seed))
            call_with_retry(lambda: transport.send("GET", "/x"), policy, clock)
            return clock.sleeps

        reference = random.Random(11)
        expected = [reference.uniform(0.0, ceiling) for ceiling in (1.0, 2.0, 3.0)]
        assert_close(self, sleeps_for(11), expected, "sleeps with seed 11")
        assert_close(self, sleeps_for(11), sleeps_for(11), "second run with seed 11")


class BucketRegistryTests(unittest.TestCase):
    def test_forgetting_idle_keys_never_hands_out_extra_tokens(self):
        clock = FakeClock()
        registry = BucketRegistry(clock, default_limit=Limit(10, per=100.0), idle_ttl=30.0)
        for _ in range(10):
            self.assertTrue(registry.try_acquire("u"))
        for second in range(60):
            clock.advance(1.0)
            registry.try_acquire(f"other-{second}")
        self.assertFalse(registry.try_acquire("u", 7), "6 tokens were earned in 60 s, not 7+")
        self.assertTrue(registry.try_acquire("u", 5), "6 tokens should have been earned in 60 s")

    def test_memory_stays_bounded_with_many_one_off_keys(self):
        clock = FakeClock()
        registry = BucketRegistry(clock, default_limit=Limit(5, per=1.0), idle_ttl=60.0)
        peak = 0
        for user in range(50_000):
            registry.try_acquire(f"user:{user}")
            clock.advance(0.1)
            peak = max(peak, len(registry))
        self.assertLess(peak, 5_000, f"{peak} buckets kept for keys last seen minutes ago")


class AcquireValidationTests(unittest.TestCase):
    def test_taking_several_tokens_is_all_or_nothing(self):
        bucket = TokenBucket(capacity=5, refill_per_sec=1, clock=FakeClock())
        self.assertTrue(bucket.try_acquire(3))
        self.assertFalse(bucket.try_acquire(3), "granted 3 tokens when only 2 were left")
        self.assertTrue(bucket.try_acquire(2), "the refused request must not have taken tokens")

    def test_a_request_larger_than_the_capacity_is_an_error(self):
        bucket = TokenBucket(capacity=5, refill_per_sec=1, clock=FakeClock())
        with self.assertRaises(ValueError, msg="try_acquire(6) on a capacity of 5"):
            bucket.try_acquire(6)
        with self.assertRaises(ValueError, msg="time_until_available(6) on a capacity of 5"):
            bucket.time_until_available(6)
        self.assertEqual(drain(bucket), 5, "the rejected requests changed the bucket")

    def test_a_request_for_zero_or_negative_tokens_is_an_error(self):
        bucket = TokenBucket(capacity=5, refill_per_sec=1, clock=FakeClock())
        drain(bucket)
        for n in (0, -1, -5):
            with self.assertRaises(ValueError, msg=f"try_acquire({n})"):
                bucket.try_acquire(n)
            with self.assertRaises(ValueError, msg=f"time_until_available({n})"):
                bucket.time_until_available(n)
        self.assertFalse(bucket.try_acquire(), "a negative request added tokens to the bucket")


if __name__ == "__main__":
    unittest.main()
