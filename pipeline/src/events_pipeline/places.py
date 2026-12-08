"""Eat nearby: restaurants, cafés and bars in Chicago from OpenStreetMap (Overpass API).

Monthly ("Places refresh" workflow). Free; data © OpenStreetMap contributors (ODbL), credited
on the site. Chains are left out (anything with a brand tag), as are places OSM marks closed.

    python -m events_pipeline.places [--dry-run]
"""
from __future__ import annotations

import argparse
import os
import re
import sys

import time
import httpx

# The main Overpass server is free and often busy (502/504); a mirror is tried in turn.
OVERPASS_SERVERS = [os.environ.get("OVERPASS_URL", "https://overpass-api.de/api/interpreter"),
                    "https://overpass.private.coffee/api/interpreter",
                    "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
UA = os.environ.get("USER_AGENT", "ChicagoEventsApp/0.1 (github.com/stephenmoy14/events-app)")
# Each city's box comes from its config (places_bbox: [south, west, north, east]).
CHICAGO_BBOX = (41.62, -87.96, 42.06, -87.52)
KINDS = ("restaurant", "cafe", "bar", "pub", "ice_cream", "fast_food", "biergarten")

def query(bbox) -> str:
    return f"""
[out:json][timeout:240];
nwr["amenity"~"^({'|'.join(KINDS)})$"]["name"]({bbox[0]},{bbox[1]},{bbox[2]},{bbox[3]});
out center tags;
"""


def fetch(bbox=CHICAGO_BBOX, attempts: int = 3) -> list[dict]:
    last: Exception | None = None
    for attempt in range(attempts):
        for server in OVERPASS_SERVERS:
            try:
                r = httpx.post(server, data={"data": query(bbox)}, headers={"User-Agent": UA}, timeout=300)
                r.raise_for_status()
                return r.json()["elements"]
            except (httpx.HTTPError, ValueError, KeyError) as exc:
                print(f"[places] {server}: {exc}", file=sys.stderr)
                last = exc
        time.sleep(60 * (attempt + 1))
    raise RuntimeError(f"every Overpass server failed: {last}")


def parse(elements: list[dict], keep_chains: bool = False) -> list[dict]:
    out = []
    for el in elements:
        t = el.get("tags") or {}
        name = (t.get("name") or "").strip()
        lat = el.get("lat") or (el.get("center") or {}).get("lat")
        lon = el.get("lon") or (el.get("center") or {}).get("lon")
        if not name or lat is None or lon is None:
            continue
        if any(k.startswith(("disused", "abandoned", "was:")) for k in t) or t.get("end_date"):
            continue
        if not keep_chains and (t.get("brand") or t.get("brand:wikidata")):
            continue
        cuisine = t.get("cuisine")
        if cuisine:
            cuisine = ", ".join(c.replace("_", " ").strip().capitalize() for c in re.split(r"[;,]", cuisine)[:2] if c.strip())
        num, street = t.get("addr:housenumber"), t.get("addr:street")
        out.append({
            "osm_id": f"{el['type']}/{el['id']}",
            "name": name,
            "kind": t["amenity"],
            "cuisine": cuisine or None,
            "lat": round(float(lat), 6),
            "lon": round(float(lon), 6),
            "address": f"{num} {street}" if num and street else None,
            "website": t.get("website") or t.get("contact:website"),
            "opening_hours": (t.get("opening_hours") or "").strip()[:255] or None,
        })
    return out


def save(conn, rows: list[dict], city: str = "chicago") -> str:
    if conn.execute("select to_regclass('public.places')").fetchone()[0] is None:
        return "skipped (run migration 0015)"
    from .db import has_column
    with_city = has_column(conn, "places", "city")
    with_hours = has_column(conn, "places", "opening_hours")  # migration 0023
    for r in rows:
        r["city"] = city
        r.setdefault("opening_hours", None)
    with conn.cursor() as cur:
        cur.executemany(
            """insert into places (osm_id, name, kind, cuisine, lat, lon, address, website, refreshed_at"""
            + (", city" if with_city else "") + (", opening_hours" if with_hours else "") + """)
               values (%(osm_id)s, %(name)s, %(kind)s, %(cuisine)s, %(lat)s, %(lon)s, %(address)s, %(website)s, now()"""
            + (", %(city)s" if with_city else "") + (", %(opening_hours)s" if with_hours else "") + ")" + """
               on conflict (osm_id) do update set name = excluded.name, kind = excluded.kind,
                 cuisine = excluded.cuisine, lat = excluded.lat, lon = excluded.lon,
                 address = excluded.address, website = excluded.website, refreshed_at = now()"""
            + (", opening_hours = excluded.opening_hours" if with_hours else ""),
            rows,
        )
    # Places gone from OSM (closed, renamed into a chain…) since this refresh started.
    gone = conn.execute("delete from places where refreshed_at < now() - interval '1 hour'"
                        + (" and city = %s" if with_city else ""), ([city] if with_city else [])).rowcount
    conn.commit()
    return f"{len(rows)} places saved, {gone} removed"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--city", default="chicago")
    args = ap.parse_args(argv)
    from .config import load_city
    bbox = tuple(load_city(args.city).get("places_bbox") or CHICAGO_BBOX)
    rows = parse(fetch(bbox))
    kinds: dict[str, int] = {}
    for r in rows:
        kinds[r["kind"]] = kinds.get(r["kind"], 0) + 1
    print(f"{len(rows)} places from OpenStreetMap: {kinds}")
    if args.dry_run:
        for r in rows[:15]:
            print(" ", r)
        return 0
    from . import db
    note = save(db.connect(), rows, args.city)
    print(note)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        open(os.environ["GITHUB_STEP_SUMMARY"], "a").write(f"## Places refresh\n\n{note}. Kinds: {kinds}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
