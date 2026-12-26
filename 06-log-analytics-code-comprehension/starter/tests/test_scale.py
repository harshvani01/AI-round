import math
import unittest
from collections import Counter

from helpers import DAY, T0, CountingFloat, attempt, generate_events
from logtool.report import top_slowest
from logtool.store import LogStore
from logtool.windows import iter_windows

EVENT_COUNT = 100_000


class ScaleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.events = generate_events(EVENT_COUNT, seed=2026)

    def test_a_day_of_one_minute_windows_stays_within_the_scan_budget(self):
        store = LogStore(self.events, scan_budget=3 * EVENT_COUNT)
        windows, problem = attempt(lambda: list(iter_windows(store, T0, T0 + DAY, 60)))
        if problem:
            self.fail(f"1-minute windows over {EVENT_COUNT} events: {problem}")
        self.assertEqual(len(windows), 1440)
        self.assertGreaterEqual(
            store.scanned,
            EVENT_COUNT,
            "every event has to be examined at least once to be counted",
        )
        expected = Counter((event.ts - T0) // 60 for event in self.events)
        for index, window in enumerate(windows):
            self.assertEqual(window.count, expected[index], f"window {index}")

    def test_top_slowest_over_a_whole_day_reads_each_event_about_once(self):
        store = LogStore(self.events, scan_budget=2 * EVENT_COUNT)
        rows, problem = attempt(lambda: top_slowest(store, T0, T0 + DAY, n=5))
        if problem:
            self.fail(f"top_slowest over {EVENT_COUNT} events: {problem}")
        self.assertEqual(len(rows), 5)

    def test_top_slowest_stays_within_its_comparison_budget(self):
        events = generate_events(20_000, seed=11, latency_type=CountingFloat)
        group_sizes = Counter(event.endpoint for event in events).values()
        allowed = int(1.5 * sum(k * math.log2(k) for k in group_sizes))
        CountingFloat.comparisons = 0
        top_slowest(LogStore(events), T0, T0 + DAY, n=5)
        used = CountingFloat.comparisons
        if used > allowed:
            self.fail(
                f"top_slowest made {used} latency comparisons for {len(events)} events; "
                f"at most {allowed} allowed"
            )
