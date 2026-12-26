import random
import unittest

from helpers import drain
from httpkit import FakeClock, TokenBucket


class TokenBucketTests(unittest.TestCase):
    def test_new_bucket_starts_full(self):
        bucket = TokenBucket(capacity=5, refill_per_sec=1, clock=FakeClock())
        self.assertEqual(drain(bucket), 5)

    def test_refill_adds_whole_tokens_as_time_passes(self):
        clock = FakeClock()
        bucket = TokenBucket(capacity=10, refill_per_sec=2, clock=clock)
        drain(bucket)
        clock.advance(3.0)
        self.assertEqual(drain(bucket), 6)

    def test_refill_never_exceeds_capacity(self):
        clock = FakeClock()
        bucket = TokenBucket(capacity=3, refill_per_sec=5, clock=clock)
        drain(bucket)
        clock.advance(3600.0)
        self.assertEqual(drain(bucket), 3)

    def test_time_until_available_is_zero_when_a_token_is_ready(self):
        bucket = TokenBucket(capacity=2, refill_per_sec=1, clock=FakeClock())
        self.assertEqual(bucket.time_until_available(), 0.0)
        self.assertEqual(bucket.time_until_available(2), 0.0)

    def test_time_until_available_is_the_time_to_earn_the_missing_tokens(self):
        bucket = TokenBucket(capacity=4, refill_per_sec=4, clock=FakeClock())
        drain(bucket)
        self.assertAlmostEqual(bucket.time_until_available(), 0.25)
        self.assertAlmostEqual(bucket.time_until_available(3), 0.75)

    def test_polling_faster_than_the_refill_interval_still_gets_a_token(self):
        clock = FakeClock()
        bucket = TokenBucket(capacity=1, refill_per_sec=10, clock=clock)
        self.assertTrue(bucket.try_acquire())
        granted_at = None
        for poll in range(1, 11):
            clock.advance(0.05)
            if bucket.try_acquire():
                granted_at = poll * 0.05
                break
        self.assertIsNotNone(granted_at, "no token after 500 ms of polling every 50 ms at 10/s")
        self.assertAlmostEqual(
            granted_at, 0.1, places=6, msg="the token should arrive 0.1 s after the last one"
        )

    def test_long_run_throughput_matches_the_configured_rate(self):
        for seed in range(5):
            rng = random.Random(seed)
            clock = FakeClock()
            bucket = TokenBucket(capacity=5, refill_per_sec=3, clock=clock)
            granted = drain(bucket)
            while clock.now() < 100.0:
                clock.advance(rng.uniform(0.01, 0.09))
                granted += drain(bucket)
            expected = 5 + 3 * clock.now()
            self.assertTrue(
                expected - 1.0 <= granted <= expected + 0.01,
                f"seed={seed}: granted {granted} requests in {clock.now():.0f}s, "
                f"expected about {expected:.0f}",
            )

    def test_waiting_the_advertised_time_always_yields_a_token(self):
        rng = random.Random(7)
        for case in range(300):
            start = rng.choice([0.0, 1000.0, 86_400.5, 1_234_567.891])
            rate = rng.choice([0.3, 0.7, 2.5, 3.0, 7.0, 13.0, 100.0])
            n = rng.choice([1, 1, 2, 3])
            clock = FakeClock(start)
            bucket = TokenBucket(capacity=4, refill_per_sec=rate, clock=clock)
            drain(bucket)
            for _ in range(10):
                clock.advance(bucket.time_until_available(n) * rng.random())
                wait = bucket.time_until_available(n)
                clock.advance(wait)
                self.assertTrue(
                    bucket.try_acquire(n),
                    f"case={case} start={start} rate={rate} n={n}: "
                    f"no token after waiting the advertised {wait!r}s",
                )


if __name__ == "__main__":
    unittest.main()
