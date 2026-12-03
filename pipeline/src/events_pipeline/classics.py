"""Sync config/cities/chicago_classics.yaml into the classics table (migration 0014).

Writes only the descriptive columns; status, status_note, status_until and last_checked are
left alone, so changes made in the Table Editor (or by the weekly check, later) stick.
Places removed from the file are kept with in_file = false and hidden by the website.
"""
from __future__ import annotations

from pathlib import Path

import yaml

COLUMNS = ["slug", "name", "type", "tags", "area", "community_area", "address", "lat", "lon",
           "since", "why", "tips", "website", "ages", "months"]

UPSERT = f"""
insert into classics ({", ".join(COLUMNS)}, in_file, synced_at)
values ({", ".join(f"%({c})s" for c in COLUMNS)}, true, now())
on conflict (slug) do update set
    {", ".join(f"{c} = excluded.{c}" for c in COLUMNS if c != "slug")},
    in_file = true, synced_at = now()
"""


def load(root: Path) -> list[dict]:
    rows = yaml.safe_load((root / "config/cities/chicago_classics.yaml").read_text(encoding="utf-8"))["classics"]
    return [{c: (r.get(c) if c not in ("tags", "tips") else r.get(c) or []) for c in COLUMNS} for r in rows]


def sync(conn, root: Path) -> str:
    exists = conn.execute("select to_regclass('public.classics')").fetchone()[0]
    if not exists:
        return "skipped (run migration 0014)"
    rows = load(root)
    for r in rows:
        conn.execute(UPSERT, r)
    gone = conn.execute("update classics set in_file = false where in_file and not (slug = any(%s))",
                        ([r["slug"] for r in rows],)).rowcount
    return f"{len(rows)} synced" + (f", {gone} removed from file" if gone else "")
