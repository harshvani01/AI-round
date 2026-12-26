import unittest

from helpers import T0, log_line, make_event
from logtool.models import EndpointStats
from logtool.parser import parse_lines
from logtool.report import EMPTY_TABLE, render_table, render_window_table, top_slowest
from logtool.store import LogStore


def group(endpoint, latency, size=7, start=0):
    return [
        make_event(T0 + start + i, endpoint=endpoint, latency_ms=latency) for i in range(size)
    ]


class TopSlowestTests(unittest.TestCase):
    def test_ranked_by_p95_with_the_endpoint_name_as_tie_break(self):
        events = group("GET /b", 50.0) + group("GET /a", 50.0)
        events += group("GET /c", 90.0) + group("GET /d", 10.0)
        rows = top_slowest(LogStore(events), T0, T0 + 60)
        got = [row.endpoint for row in rows]
        want = ["GET /c", "GET /a", "GET /b", "GET /d"]
        self.assertTrue(got == want, f"ranking is {got}, expected {want}")

    def test_n_and_min_count_limit_the_rows(self):
        events = group("GET /a", 10.0) + group("GET /b", 20.0) + group("GET /c", 999.0, size=3)
        store = LogStore(events)
        cases = [
            ({}, ["GET /c", "GET /b", "GET /a"]),
            ({"n": 1, "min_count": 5}, ["GET /b"]),
            ({"min_count": 5}, ["GET /b", "GET /a"]),
            ({"n": 0}, []),
        ]
        for options, want in cases:
            got = [row.endpoint for row in top_slowest(store, T0, T0 + 60, **options)]
            self.assertTrue(got == want, f"top_slowest(**{options}) gave {got}, expected {want}")

    def test_only_events_inside_the_range_are_ranked(self):
        events = group("GET /a", 50.0, start=10) + group("GET /b", 900.0, start=500)
        rows = top_slowest(LogStore(events), T0, T0 + 100)
        got = [row.endpoint for row in rows]
        self.assertTrue(got == ["GET /a"], f"ranked {got}, expected only ['GET /a']")

    def test_requests_that_differ_only_in_ids_share_a_row(self):
        lines = [
            log_line(ts="2026-03-14T00:00:01Z", target="/orders/1/items/2", latency="100ms"),
            log_line(ts="2026-03-14T00:00:02Z", target="/orders/7/items/9", latency="120ms"),
            log_line(ts="2026-03-14T00:00:03Z", target="/orders/42/items/5", latency="140ms"),
        ]
        store = LogStore(parse_lines(lines).events)
        rows = top_slowest(store, T0, T0 + 60)
        endpoints = [row.endpoint for row in rows]
        self.assertEqual(len(rows), 1, f"expected one row for the three requests, got {endpoints}")
        self.assertEqual((rows[0].endpoint, rows[0].count), ("GET /orders/:id/items/:id", 3))


class RenderTests(unittest.TestCase):
    def test_table_columns_are_aligned(self):
        rows = [
            EndpointStats("POST /checkout", 12, 3, 400.0, 380.0, 480.0, 490.0, 500.0),
            EndpointStats("GET /health", 1000, 0, 5.0, 5.0, 6.0, 7.0, 40.0),
        ]
        expected = [
            "ENDPOINT        COUNT  ERR%    P50    P95    P99    MAX",
            "POST /checkout     12  25.0  380.0  480.0  490.0  500.0",
            "GET /health      1000   0.0    5.0    6.0    7.0   40.0",
        ]
        got = render_table(rows).splitlines()
        self.assertEqual(len(got), len(expected), "number of table lines")
        for index, (line, want) in enumerate(zip(got, expected)):
            self.assertEqual(line, want, f"table line {index}")

    def test_tables_without_rows_say_so(self):
        self.assertEqual(render_table([]), EMPTY_TABLE)
        self.assertEqual(render_window_table([]), EMPTY_TABLE)
