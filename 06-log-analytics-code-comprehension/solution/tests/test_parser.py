import unittest

from helpers import log_line
from logtool.parser import ParseError, parse_line, parse_lines


class ParseLineTests(unittest.TestCase):
    def test_reads_every_field_of_a_well_formed_line(self):
        event = parse_line(log_line(method="get"))
        self.assertEqual(event.ts, 1773480413)
        self.assertEqual(event.method, "GET")
        self.assertEqual(event.path, "/orders/1234/items?x=1")
        self.assertEqual(event.endpoint, "GET /orders/:id/items")
        self.assertEqual(event.status, 200)
        self.assertEqual(event.latency_ms, 87.0)
        self.assertEqual(event.size_bytes, 512)

    def test_latency_in_seconds_is_converted_to_milliseconds(self):
        self.assertEqual(parse_line(log_line(latency="2s")).latency_ms, 2000.0)
        self.assertEqual(parse_line(log_line(latency="2ms")).latency_ms, 2.0)

    def test_a_date_that_does_not_exist_is_malformed(self):
        with self.assertRaises(ParseError):
            parse_line(log_line(ts="2026-02-30T10:00:00Z"))


class ParseLinesTests(unittest.TestCase):
    def test_malformed_lines_are_counted_and_the_first_few_sampled(self):
        lines = [log_line(), "", "garbage", log_line(status=500)]
        lines += [f"bad line {i}" for i in range(6)]
        result = parse_lines(lines)
        self.assertEqual(len(result.events), 2)
        self.assertEqual(result.skipped, 7)
        expected = [(3, "garbage")] + [(5 + i, f"bad line {i}") for i in range(4)]
        self.assertTrue(
            result.samples == expected, f"samples are {result.samples}, expected {expected}"
        )
