"""Sync config/cities/<city>_classics.yaml into the classics table (migrations 0014, 0017).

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


def classics_file(root: Path, city: str = "chicago") -> Path:
    return root / "config" / "cities" / f"{city}_classics.yaml"


def load(root: Path, city: str = "chicago") -> list[dict]:
    path = classics_file(root, city)
    if not path.exists():
        return []
    rows = yaml.safe_load(path.read_text(encoding="utf-8"))["classics"] or []
    return [{c: (r.get(c) if c not in ("tags", "tips") else r.get(c) or []) for c in COLUMNS} for r in rows]


def sync(conn, root: Path, city: str = "chicago") -> str:
    exists = conn.execute("select to_regclass('public.classics')").fetchone()[0]
    if not exists:
        return "skipped (run migration 0014)"
    rows = load(root, city)
    if not rows:
        return "no classics file for this city"
    from .db import has_column
    with_city = has_column(conn, "classics", "city")
    for r in rows:
        conn.execute(UPSERT, r)
        if with_city:
            conn.execute("update classics set city = %s where slug = %s and city <> %s", (city, r["slug"], city))
    scope = " and city = %s" if with_city else ""
    gone = conn.execute("update classics set in_file = false where in_file and not (slug = any(%s))" + scope,
                        ([r["slug"] for r in rows], *([city] if with_city else []))).rowcount
    return f"{len(rows)} synced" + (f", {gone} removed from file" if gone else "")
