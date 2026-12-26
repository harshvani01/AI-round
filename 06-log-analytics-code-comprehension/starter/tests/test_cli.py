import unittest

from helpers import log_line, run_cli

NINE = "2026-03-14T09:{minute:02d}:{second:02d}Z"


def at(minute, second=0):
    return NINE.format(minute=minute, second=second)


class CliTests(unittest.TestCase):
    def test_prints_the_slowest_endpoints_first(self):
        text = "\n".join(
            [
                log_line(ts=at(0, 0), target="/health", latency="5ms"),
                log_line(ts=at(0, 10), target="/search", latency="210ms"),
                log_line(ts=at(0, 20), method="POST", target="/checkout", latency="480ms"),
            ]
        )
        code, out, err = run_cli(["-", "--top", "2"], text)
        self.assertEqual(code, 0)
        rows = out.splitlines()
        self.assertEqual(len(rows), 3)
        self.assertTrue(rows[1].startswith("POST /checkout"), f"slowest row is {rows[1]!r}")
        self.assertTrue(rows[2].startswith("GET /search"), f"second row is {rows[2]!r}")

    def test_default_range_covers_the_whole_file(self):
        text = "\n".join(
            [
                log_line(ts=at(0, 0), target="/orders/1"),
                log_line(ts=at(0, 30), target="/orders/2"),
                log_line(ts=at(1, 0), target="/orders/3"),
            ]
        )
        code, out, err = run_cli(["-"], text)
        self.assertEqual(code, 0)
        row = out.splitlines()[1]
        self.assertTrue(row.startswith("GET /orders/:id"), row)
        self.assertEqual(int(row.split()[2]), 3, "requests counted for GET /orders/:id")

    def test_malformed_lines_produce_a_warning_but_not_a_failure(self):
        text = "\n".join([log_line(), "garbage here", log_line(status=500), "another bad one"])
        code, out, err = run_cli(["-"], text)
        self.assertEqual(code, 0)
        self.assertIn("skipped 2 malformed line(s)", err)
        self.assertIn("first at line 2", err)
        self.assertTrue(out.startswith("ENDPOINT"), f"output starts with {out[:40]!r}")

    def test_missing_file_exits_with_status_2(self):
        code, out, err = run_cli(["no-such-file.log"])
        self.assertEqual(code, 2)
        self.assertEqual(out, "")
        self.assertIn("error", err)

    def test_window_option_adds_a_per_window_table(self):
        text = "\n".join(
            [
                log_line(ts=at(0, 10), target="/orders/1"),
                log_line(ts=at(0, 40), target="/orders/2", status=503),
                log_line(ts=at(1, 20), target="/orders/3"),
            ]
        )
        args = ["-", "--from", at(0), "--to", at(3), "--window", "60"]
        code, out, err = run_cli(args, text)
        self.assertEqual(code, 0)
        table = out.split("\n\n")[1].splitlines()
        self.assertTrue(table[0].startswith("WINDOW START"), table[0])
        requests = [int(line.split()[1]) for line in table[1:]]
        errors = [int(line.split()[2]) for line in table[1:]]
        self.assertTrue(requests == [2, 1, 0], f"requests per window {requests}, want [2, 1, 0]")
        self.assertTrue(errors == [1, 0, 0], f"errors per window {errors}, want [1, 0, 0]")

    def test_a_range_that_ends_at_or_before_its_start_is_rejected(self):
        text = log_line(ts=at(0, 10))
        code, out, err = run_cli(["-", "--from", at(1), "--to", at(0)], text)
        self.assertEqual(code, 2, "exit status when --to is before --from")
        code, out, err = run_cli(["-", "--from", at(1), "--to", at(1)], text)
        self.assertEqual(code, 2, "exit status when --to equals --from")
