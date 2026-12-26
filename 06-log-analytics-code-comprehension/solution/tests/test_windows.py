import unittest
from collections import Counter

from helpers import T0, generate_events, make_event
from logtool.store import LogStore
from logtool.windows import iter_windows


class IterWindowsTests(unittest.TestCase):
    def test_windows_tile_the_range_starting_at_its_start(self):
        store = LogStore([make_event(T0 + 45)])
        windows = list(iter_windows(store, T0 + 30, T0 + 200, 60))
        bounds = [(w.start - T0, w.end - T0) for w in windows]
        want = [(30, 90), (90, 150), (150, 200)]
        self.assertTrue(bounds == want, f"window bounds are {bounds}, expected {want}")

    def test_windows_without_events_are_still_yielded(self):
        store = LogStore([make_event(T0 + 5), make_event(T0 + 250)])
        windows = list(iter_windows(store, T0, T0 + 300, 60))
        counts = [w.count for w in windows]
        want = [1, 0, 0, 0, 1]
        self.assertTrue(counts == want, f"window counts are {counts}, expected {want}")

    def test_counts_errors_and_endpoints_per_window(self):
        store = LogStore(
            [
                make_event(T0 + 10, endpoint="GET /a", status=200, latency_ms=10.0),
                make_event(T0 + 20, endpoint="GET /a", status=503, latency_ms=30.0),
                make_event(T0 + 30, endpoint="GET /b", status=500, latency_ms=50.0),
                make_event(T0 + 70, endpoint="GET /a", status=200, latency_ms=70.0),
            ]
        )
        first, second = iter_windows(store, T0, T0 + 120, 60)
        self.assertEqual(first.count, 3, "requests in the first window")
        self.assertEqual(first.errors, 2, "errors in the first window")
        self.assertEqual(set(first.endpoints), {"GET /a", "GET /b"})
        self.assertEqual(first.endpoints["GET /a"].count, 2)
        self.assertEqual(second.count, 1, "requests in the second window")
        self.assertEqual(second.errors, 0, "errors in the second window")
        self.assertEqual(set(second.endpoints), {"GET /a"})

    def test_an_event_on_a_window_boundary_is_counted_once(self):
        store = LogStore([make_event(T0 + 59), make_event(T0 + 60), make_event(T0 + 61)])
        windows = list(iter_windows(store, T0, T0 + 120, 60))
        counts = [w.count for w in windows]
        if counts != [1, 2]:
            self.fail(f"events at 59, 60 and 61 s gave window counts {counts}, expected [1, 2]")

    def test_window_counts_add_up_to_the_number_of_events(self):
        events = generate_events(3000, seed=7, span=3600)
        windows = list(iter_windows(LogStore(events), T0, T0 + 3600, 60))
        self.assertEqual(len(windows), 60)
        self.assertEqual(sum(w.count for w in windows), len(events), "total of the window counts")
        expected = Counter((event.ts - T0) // 60 for event in events)
        for index, window in enumerate(windows):
            self.assertEqual(window.count, expected[index], f"window {index}")

    def test_rejects_a_non_positive_width_and_an_empty_range(self):
        store = LogStore([make_event(T0)])
        with self.assertRaises(ValueError):
            list(iter_windows(store, T0, T0 + 60, 0))
        with self.assertRaises(ValueError):
            list(iter_windows(store, T0, T0 + 60, -5))
        with self.assertRaises(ValueError):
            list(iter_windows(store, T0 + 60, T0 + 60, 60))
