"""Quarterly: suggest places for the Chicago Classics list.

Venues that keep showing up in our events over the past year (many events on many different
days) and aren't classics yet. Suggestions only: add the ones you like to
config/cities/chicago_classics.yaml (or ask Claude to write them up).

    python -m events_pipeline.classics_suggest
"""
from __future__ import annotations

import os
import re
import sys
from pathlib import Path

from . import db
from .classics import load
from .config import _find_root

# Busy venues that aren't "classics" material (library branches, online, generic places).
SKIP = re.compile(r"^(chicago public library|online|virtual|tba|tbd|various|multiple)|zoom", re.I)
STOP = {"the", "of", "and", "at", "chicago", "center", "house", "museum", "park", "theatre", "theater",
        "club", "bar", "restaurant", "inn", "hall", "original", "co"}

QUERY = """
select min(venue_name) as venue, count(*) as events, count(distinct (start_at at time zone 'America/Chicago')::date) as days,
       avg(lat)::float8 as lat, avg(lon)::float8 as lon, mode() within group (order by neighborhood) as area
from events
where venue_name is not null and duplicate_of is null and start_at > now() - interval '365 days'
group by lower(regexp_replace(venue_name, '[^a-zA-Z0-9 ]', '', 'g'))
having count(distinct (start_at at time zone 'America/Chicago')::date) >= 10
order by days desc
limit 200
"""


def words(name: str) -> set[str]:
    return {w for w in re.split(r"[^a-z0-9]+", name.lower().replace("'", "")) if len(w) > 2 and w not in STOP}


def main() -> int:
    classics = load(_find_root())
    known = [(words(c["name"]), c["lat"], c["lon"]) for c in classics]
    conn = db.connect()
    rows = conn.execute(QUERY).fetchall()
    out = []
    for venue, events, days, lat, lon, area in rows:
        if SKIP.search(venue or ""):
            continue
        w = words(venue)
        near_known = any(
            (w & kw) and (lat is None or (abs(lat - klat) < 0.003 and abs(lon - klon) < 0.004)) for kw, klat, klon in known
        )
        if near_known:
            continue
        out.append((venue, events, days, area))
    lines = [f"## Classics suggestions: {len(out)} busy venues that aren't classics yet", "",
             "Venues with events on at least 10 different days in the past year. Add any that are true "
             "long-standing Chicago places to `config/cities/chicago_classics.yaml`.", "",
             "| Venue | Area | Days with events | Events |", "|---|---|---|---|"]
    lines += [f"| {v} | {a or ''} | {d} | {e} |" for v, e, d, a in out[:40]]
    text = "\n".join(lines)
    print(text)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        Path(os.environ["GITHUB_STEP_SUMMARY"]).open("a", encoding="utf-8").write(text + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
