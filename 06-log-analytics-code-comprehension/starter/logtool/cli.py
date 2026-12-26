"""Command line entry point: ``python -m logtool.cli access.log --top 5``."""

from __future__ import annotations

import argparse
import sys
from typing import List, Optional

from .models import ParseResult
from .parser import parse_file, parse_lines
from .report import render_table, render_window_table, top_slowest
from .store import LogStore
from .timeutil import parse_iso
from .windows import iter_windows


def _positive_int(text: str) -> int:
    try:
        value = int(text)
    except ValueError:
        raise argparse.ArgumentTypeError(f"not an integer: {text!r}") from None
    if value <= 0:
        raise argparse.ArgumentTypeError("must be a positive integer")
    return value


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m logtool.cli",
        description="Report the slowest endpoints found in an access log.",
    )
    parser.add_argument("logfile", help="path to the log file, or - to read stdin")
    parser.add_argument("--from", dest="start", metavar="TIME", help="range start, inclusive")
    parser.add_argument("--to", dest="end", metavar="TIME", help="range end, exclusive")
    parser.add_argument("--top", type=_positive_int, default=10, help="rows to show")
    parser.add_argument(
        "--min-count",
        type=_positive_int,
        default=1,
        help="ignore endpoints with fewer requests than this",
    )
    parser.add_argument(
        "--window",
        type=_positive_int,
        metavar="SECONDS",
        help="also print request and error totals per window of this width",
    )
    return parser


def _load(path: str) -> ParseResult:
    if path == "-":
        return parse_lines(sys.stdin)
    return parse_file(path)


def main(argv: Optional[List[str]] = None) -> int:
    """Run the tool; returns the process exit code (0 ok, 1 no data, 2 bad input)."""
    args = _build_parser().parse_args(argv)
    try:
        result = _load(args.logfile)
    except OSError as exc:
        print(f"error: cannot read {args.logfile}: {exc.strerror or exc}", file=sys.stderr)
        return 2
    if result.skipped:
        number, text = result.samples[0]
        print(
            f"warning: skipped {result.skipped} malformed line(s); "
            f"first at line {number}: {text[:60]!r}",
            file=sys.stderr,
        )
    if not result.events:
        print("error: no valid log lines found", file=sys.stderr)
        return 1

    store = LogStore(result.events)
    first, last = store.span()
    try:
        start = parse_iso(args.start) if args.start else first
        end = parse_iso(args.end) if args.end else last
    except ValueError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    if end < start:
        print("error: --to must not be before --from", file=sys.stderr)
        return 2

    rows = top_slowest(store, start, end, n=args.top, min_count=args.min_count)
    print(render_table(rows))
    if args.window:
        print()
        print(render_window_table(iter_windows(store, start, end, args.window)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
