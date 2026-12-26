import unittest

from helpers import T0, exact_rank, make_event
from logtool.stats import percentile, summarize

RAMP = [float(i) for i in range(1, 2501)]


class PercentileTests(unittest.TestCase):
    def test_median_of_an_odd_number_of_values(self):
        self.assertEqual(percentile([10.0, 20.0, 30.0], 50), 20.0)

    def test_median_of_an_even_number_of_values_is_the_lower_middle(self):
        self.assertEqual(percentile([10.0, 20.0, 30.0, 40.0], 50), 20.0)

    def test_hundredth_percentile_is_the_maximum(self):
        self.assertEqual(percentile([5.0, 6.0, 7.0], 100), 7.0)

    def test_matches_nearest_rank_for_many_sizes(self):
        for p in (50, 75, 90, 95, 99, 99.5, 99.9, 99.99, 100):
            for n in range(1, len(RAMP) + 1):
                got = percentile(RAMP[:n], p)
                want = exact_rank(p, n)
                if got != want:
                    self.fail(f"p{p} of the values 1..{n}: got {got}, want {want}")

    def test_rejects_empty_input_and_out_of_range_percentiles(self):
        with self.assertRaises(ValueError):
            percentile([], 50)
        with self.assertRaises(ValueError):
            percentile([1.0], 0)
        with self.assertRaises(ValueError):
            percentile([1.0], 100.5)


class SummarizeTests(unittest.TestCase):
    def test_groups_by_endpoint_and_computes_basic_figures(self):
        events = [
            make_event(T0, endpoint="GET /a", latency_ms=10.0),
            make_event(T0 + 1, endpoint="GET /a", latency_ms=30.0),
            make_event(T0 + 2, endpoint="GET /b", latency_ms=120.0),
        ]
        stats = summarize(events)
        self.assertEqual(set(stats), {"GET /a", "GET /b"})
        a = stats["GET /a"]
        self.assertEqual(a.count, 2)
        self.assertEqual(a.mean_ms, 20.0)
        self.assertEqual(a.max_ms, 30.0)
        b = stats["GET /b"]
        self.assertEqual(b.p50_ms, 120.0, "p50 of a single value")
        self.assertEqual(b.p95_ms, 120.0, "p95 of a single value")
        self.assertEqual(b.p99_ms, 120.0, "p99 of a single value")
        self.assertEqual(b.max_ms, 120.0)

    def test_only_server_errors_count_as_errors(self):
        statuses = [200, 301, 404, 429, 499, 500, 503, 599]
        events = [make_event(T0 + i, endpoint="GET /a", status=s) for i, s in enumerate(statuses)]
        stats = summarize(events)["GET /a"]
        self.assertEqual(stats.errors, 3)
        self.assertEqual(stats.error_rate, 3 / 8)
