import unittest

from helpers import T0, make_event
from logtool.store import BudgetExceeded, LogStore


def seconds(events):
    return [event.ts - T0 for event in events]


class QueryTests(unittest.TestCase):
    def test_start_instant_is_included(self):
        store = LogStore([make_event(T0 + s) for s in (10, 20, 30)])
        got = seconds(store.query(T0 + 10, T0 + 25))
        self.assertTrue(got == [10, 20], f"query(10, 25) gave {got}, expected [10, 20]")

    def test_end_instant_is_excluded(self):
        store = LogStore([make_event(T0 + s) for s in (10, 20, 30)])
        got = seconds(store.query(T0 + 10, T0 + 30))
        self.assertTrue(got == [10, 20], f"query(10, 30) gave {got}, expected [10, 20]")

    def test_results_are_ordered_by_timestamp_even_when_added_late(self):
        store = LogStore([make_event(T0 + 30), make_event(T0 + 10)])
        store.append(make_event(T0 + 20))
        store.extend([make_event(T0 + 5), make_event(T0 + 40)])
        got = seconds(store.query(T0, T0 + 100))
        want = [5, 10, 20, 30, 40]
        self.assertTrue(got == want, f"timestamps came back as {got}, expected {want}")

    def test_events_with_equal_timestamps_keep_the_order_they_were_added_in(self):
        events = [
            make_event(T0 + 20, latency_ms=1.0),
            make_event(T0 + 10, latency_ms=2.0),
            make_event(T0 + 20, latency_ms=3.0),
            make_event(T0 + 20, latency_ms=4.0),
        ]
        store = LogStore(events)
        got = [event.latency_ms for event in store.query(T0, T0 + 100)]
        want = [2.0, 1.0, 3.0, 4.0]
        self.assertTrue(got == want, f"latencies in query order are {got}, expected {want}")

    def test_method_filter_ignores_case(self):
        store = LogStore(
            [
                make_event(T0 + 1, method="GET"),
                make_event(T0 + 2, method="POST"),
                make_event(T0 + 3, method="GET"),
            ]
        )
        cases = [("post", [2]), ("GET", [1, 3]), (None, [1, 2, 3])]
        for method, want in cases:
            got = seconds(store.query(T0, T0 + 10, method=method))
            self.assertTrue(got == want, f"method={method!r} returned {got}, expected {want}")


class WorkAccountingTests(unittest.TestCase):
    def test_scanned_counts_the_events_a_query_looked_at(self):
        store = LogStore([make_event(T0 + 2 * i) for i in range(100)])
        result = store.query(T0 + 20, T0 + 41)
        self.assertEqual(len(result), 11)
        self.assertGreaterEqual(store.scanned, len(result))
        first = store.scanned
        store.query(T0 + 20, T0 + 41)
        self.assertGreater(store.scanned, first, "the counter accumulates across queries")
        store.reset_counters()
        self.assertEqual(store.scanned, 0)

    def test_exceeding_the_scan_budget_raises(self):
        store = LogStore([make_event(T0 + i) for i in range(50)], scan_budget=20)
        with self.assertRaises(BudgetExceeded):
            store.query(T0, T0 + 50)
