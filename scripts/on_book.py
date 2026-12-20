#!/usr/bin/env python3
"""Called by the novel detail page with the book name as argv[1]. Fill in your own logic."""

from __future__ import annotations

import sys


def main() -> int:
    if len(sys.argv) < 2 or not sys.argv[1].strip():
        print("usage: on_book.py <book_name>", file=sys.stderr)
        return 1

    name = sys.argv[1].strip()
    print(f"on_book: received {name!r}")
    # TODO: your processing here
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
