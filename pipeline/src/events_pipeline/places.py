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

import httpx

OVERPASS = os.environ.get("OVERPASS_URL", "https://overpass-api.de/api/interpreter")
UA = os.environ.get("USER_AGENT", "ChicagoEventsApp/0.1 (github.com/stephenmoy14/events-app)")
# Chicago plus a little around it (south, west, north edges; the lake is the east edge).
BBOX = (41.62, -87.96, 42.06, -87.52)
KINDS = ("restaurant", "cafe", "bar", "pub", "ice_cream", "fast_food", "biergarten")

QUERY = f"""
[out:json][timeout:180];
nwr["amenity"~"^({'|'.join(KINDS)})$"]["name"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
out center tags;
"""


def fetch() -> list[dict]:
    r = httpx.post(OVERPASS, data={"data": QUERY}, headers={"User-Agent": UA}, timeout=240)
    r.raise_for_status()
    return r.json()["elements"]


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
        })
    return out


def save(conn, rows: list[dict]) -> str:
    if conn.execute("select to_regclass('public.places')").fetchone()[0] is None:
        return "skipped (run migration 0015)"
    with conn.cursor() as cur:
        cur.executemany(
            """insert into places (osm_id, name, kind, cuisine, lat, lon, address, website, refreshed_at)
               values (%(osm_id)s, %(name)s, %(kind)s, %(cuisine)s, %(lat)s, %(lon)s, %(address)s, %(website)s, now())
               on conflict (osm_id) do update set name = excluded.name, kind = excluded.kind,
                 cuisine = excluded.cuisine, lat = excluded.lat, lon = excluded.lon,
                 address = excluded.address, website = excluded.website, refreshed_at = now()""",
            rows,
        )
    # Places gone from OSM (closed, renamed into a chain…) since this refresh started.
    gone = conn.execute("delete from places where refreshed_at < now() - interval '1 hour'").rowcount
    conn.commit()
    return f"{len(rows)} places saved, {gone} removed"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args(argv)
    rows = parse(fetch())
    kinds: dict[str, int] = {}
    for r in rows:
        kinds[r["kind"]] = kinds.get(r["kind"], 0) + 1
    print(f"{len(rows)} places from OpenStreetMap: {kinds}")
    if args.dry_run:
        for r in rows[:15]:
            print(" ", r)
        return 0
    from . import db
    note = save(db.connect(), rows)
    print(note)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        open(os.environ["GITHUB_STEP_SUMMARY"], "a").write(f"## Places refresh\n\n{note}. Kinds: {kinds}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
