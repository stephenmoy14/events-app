"""Quarterly: suggest places for the Chicago Classics list.

Venues that keep showing up in our events over the past year (many events on many different
days) and aren't classics yet. Suggestions only: add the ones you like to
config/cities/<city>_classics.yaml (or ask Claude to write them up).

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
  and source_id in (select id from sources where coalesce(to_jsonb(sources) ->> 'city', 'chicago') = %(city)s)
group by lower(regexp_replace(venue_name, '[^a-zA-Z0-9 ]', '', 'g'))
having count(distinct (start_at at time zone 'America/Chicago')::date) >= 10
order by days desc
limit 200
"""


def words(name: str) -> set[str]:
    return {w for w in re.split(r"[^a-z0-9]+", name.lower().replace("'", "")) if len(w) > 2 and w not in STOP}


def area_names(root: Path) -> set[str]:
    """Neighborhood names, so "Greektown Chicago" or "Wrigleyville" (areas, not venues) are skipped."""
    import json
    names = {"downtown", "loop", "greektown", "wrigleyville", "chinatown", "river north", "west loop",
             "magnificent mile", "gold coast", "old town", "andersonville", "pilsen", "bucktown", "wicker park"}
    try:
        gj = json.loads((root / "config/cities/chicago_community_areas.geojson").read_text(encoding="utf-8"))
        names |= {f["properties"]["community"].lower() for f in gj["features"]}
    except (OSError, KeyError, ValueError):
        pass
    return names


def main(argv: list[str] | None = None) -> int:
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--city", default="chicago")
    args = ap.parse_args(argv)
    root = _find_root()
    classics = load(root, args.city)
    known = [(words(c["name"]), c["lat"], c["lon"]) for c in classics]
    areas = area_names(root)
    conn = db.connect()
    rows = conn.execute(QUERY, {"city": args.city}).fetchall()
    out = []
    for venue, events, days, lat, lon, area in rows:
        if SKIP.search(venue or ""):
            continue
        plain = re.sub(r"[^a-z ]", " ", venue.lower()).replace(" chicago", " ").split()
        if " ".join(plain) in areas or not plain:
            continue                       # a neighborhood, not a venue
        w = words(venue)
        # Same name words as a classic, and either no coordinates or within ~1 km (venue
        # coordinates from ticket sites can be a block or two off).
        near_known = any(
            (kw and kw <= w)               # the venue name contains the classic's whole name
            or (len(w & kw) >= min(2, len(kw)) and (lat is None or (abs(lat - klat) < 0.009 and abs(lon - klon) < 0.012)))
            for kw, klat, klon in known
        )
        if near_known:
            continue
        out.append((venue, events, days, area))
    lines = [f"## Classics suggestions: {len(out)} busy venues that aren't classics yet", "",
             "Venues with events on at least 10 different days in the past year. Add any that are true "
             f"long-standing places to `config/cities/{args.city}_classics.yaml`.", "",
             "| Venue | Area | Days with events | Events |", "|---|---|---|---|"]
    lines += [f"| {v} | {a or ''} | {d} | {e} |" for v, e, d, a in out[:40]]
    text = "\n".join(lines)
    print(text)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        Path(os.environ["GITHUB_STEP_SUMMARY"]).open("a", encoding="utf-8").write(text + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
