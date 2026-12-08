"""Monthly cleanup: delete events that ended long ago (default 90 days).

Groups and Just me keep their own copy of each event (migration 0021), so this never loses
anything someone saved. Needs migration 0023 (the prune_old_events function).

    python -m events_pipeline.cleanup [--days 90] [--dry-run]
"""
from __future__ import annotations

import argparse
import os
import sys


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=90)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args(argv)
    from . import db
    conn = db.connect()
    total = conn.execute("select count(*) from events").fetchone()[0]
    old = conn.execute(
        "select count(*) from events where coalesce(end_at, start_at) < now() - make_interval(days => %s)", (args.days,)
    ).fetchone()[0]
    if args.dry_run:
        note = f"{old} of {total} events ended more than {args.days} days ago (dry run, nothing deleted)"
    elif conn.execute("select to_regprocedure('public.prune_old_events(int)')").fetchone()[0] is None:
        note = "skipped (run migration 0023)"
    else:
        n = conn.execute("select public.prune_old_events(%s)", (args.days,)).fetchone()[0]
        conn.commit()
        note = f"deleted {n} of {total} events that ended more than {args.days} days ago"
    print(note)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        open(os.environ["GITHUB_STEP_SUMMARY"], "a").write(f"## Cleanup\n\n{note}.\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
