"""Check the Chicago Classics list against public data. Used for the first draft and,
later, as the weekly closure check. Flags only; it never changes a status by itself.

For each classic:
  1. Find it on OpenStreetMap (Nominatim): coordinates, the community area they fall in,
     and any sign OSM marks it closed (disused:*, was:*, end_date, "closed" in the name).
  2. Restaurants and bars: the latest City of Chicago food inspection at that address.
     "Out of Business" or "Business Not Located" is the strongest free closure signal.
  3. Website: does it still load?

    python -m events_pipeline.classics_check [--out classics_check.json]

Nominatim usage policy: at most 1 request a second, identifying User-Agent. Free.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from pathlib import Path

import httpx
import yaml

from .config import load_city
from .enrich import Neighborhoods

NOMINATIM = "https://nominatim.openstreetmap.org/search"
INSPECTIONS = "https://data.cityofchicago.org/resource/4ijn-s7e5.json"
UA = os.environ.get("USER_AGENT", "ChicagoEventsApp/0.1 (github.com/stephenmoy14/events-app)")
CLOSED_RESULTS = {"out of business", "business not located"}
RECENT_DAYS = 548   # an "Out of Business" older than ~18 months is usually a previous owner
FOOD_TYPES = {"eat", "drink"}


def load_classics(root: Path) -> list[dict]:
    return yaml.safe_load((root / "config/cities/chicago_classics.yaml").read_text(encoding="utf-8"))["classics"]


def full_address(c: dict) -> str:
    a = c["address"]
    return a if re.search(r",\s*[A-Z]{2}\b", a) else f"{a}, Chicago, IL"


class Checker:
    def __init__(self):
        self.http = httpx.Client(timeout=25, follow_redirects=True, headers={"User-Agent": UA})
        self._last = 0.0

    def _nominatim(self, q: str) -> list[dict]:
        wait = 1.1 - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        self._last = time.monotonic()
        r = self.http.get(NOMINATIM, params={"q": q, "format": "jsonv2", "limit": 3, "extratags": 1,
                                             "addressdetails": 1, "countrycodes": "us"})
        r.raise_for_status()
        return r.json()

    def locate(self, c: dict) -> dict:
        """Prefer a match on the place's own name (that's where closure tags live), else the address."""
        out: dict = {}
        if c.get("lat") is not None:
            return {"matched": "manual", "lat": c["lat"], "lon": c["lon"]}
        by_name = self._nominatim(f"{c['name']}, {full_address(c)}")
        hit = by_name[0] if by_name else None
        if hit is None:
            by_addr = self._nominatim(full_address(c))
            hit = by_addr[0] if by_addr else None
            out["matched"] = "address" if hit else "none"
        else:
            out["matched"] = "name"
        if not hit:
            return out
        tags = hit.get("extratags") or {}
        out.update(lat=round(float(hit["lat"]), 6), lon=round(float(hit["lon"]), 6),
                   osm=f"{hit.get('osm_type')}/{hit.get('osm_id')}", osm_kind=f"{hit.get('category')}/{hit.get('type')}",
                   osm_name=hit.get("name") or "")
        closed = [k for k in tags if k.startswith(("disused", "was:", "abandoned"))]
        if tags.get("end_date") or closed or re.search(r"\bclosed\b", out["osm_name"], re.I):
            out["osm_closed"] = {k: tags[k] for k in closed + (["end_date"] if tags.get("end_date") else [])} or True
        if tags.get("website") or tags.get("contact:website"):
            out["osm_website"] = tags.get("website") or tags.get("contact:website")
        return out

    def inspection(self, c: dict) -> dict | None:
        if "," in c["address"]:
            return None                                        # suburbs aren't in the city data
        m = re.match(r"(\d+)\s+(?:([NSEW])\s+)?(.+)$", c["address"])
        if not m:
            return None
        num, direction, street = m.group(1), m.group(2) or "", m.group(3).split()[0].upper()
        prefix = f"{num} {direction} " if direction else f"{num} "
        where = f"upper(address) like '{prefix}{street}%'"
        try:
            r = self.http.get(INSPECTIONS, params={"$where": where, "$order": "inspection_date DESC", "$limit": 5,
                                                   "$select": "dba_name,aka_name,address,inspection_date,results"})
            rows = r.json() if r.status_code == 200 else []
        except httpx.HTTPError:
            return None
        if not rows:
            return {"found": False}
        latest = rows[0]
        date = (latest.get("inspection_date") or "")[:10]
        from datetime import date as _d
        age = (_d.today() - _d.fromisoformat(date)).days if date else 9999
        return {"found": True, "name": latest.get("dba_name"), "date": date, "result": latest.get("results"),
                "closed": (latest.get("results") or "").lower() in CLOSED_RESULTS and age <= RECENT_DAYS,
                "stale": age > RECENT_DAYS}

    def website(self, url: str | None) -> dict | None:
        if not url:
            return None
        try:
            r = self.http.get(url)
            text = r.text[:200000].lower() if r.status_code == 200 else ""
            closed = bool(re.search(r"permanently closed|we have closed|closed for good|our final day", text))
            return {"status": r.status_code, "final_url": str(r.url), "says_closed": closed}
        except httpx.HTTPError as exc:
            return {"status": None, "error": type(exc).__name__}


def check_all(classics: list[dict], city: dict, only: set[str] | None = None) -> list[dict]:
    areas = Neighborhoods.from_config(city)
    ck = Checker()
    results = []
    for c in classics:
        if only and c["slug"] not in only:
            continue
        res: dict = {"slug": c["slug"], "name": c["name"], "type": c["type"], "area": c["area"]}
        try:
            res.update(ck.locate(c))
        except httpx.HTTPError as exc:
            res["locate_error"] = type(exc).__name__
        if res.get("lat") is not None and areas:
            res["community_area"] = areas.lookup(res["lat"], res["lon"])
        if c["type"] in FOOD_TYPES or "eat" in c.get("tags", []):
            res["inspection"] = ck.inspection(c)
        res["website"] = ck.website(c.get("website"))
        res["flags"] = flags(c, res)
        results.append(res)
        print("RESULT " + json.dumps(res), flush=True)
        print(f"{c['slug']:32} {res.get('matched','?'):7} {res.get('community_area') or '-':24} {'; '.join(res['flags']) or 'ok'}",
              flush=True)
    return results


def flags(c: dict, r: dict) -> list[str]:
    out = []
    if r.get("matched") in (None, "none"):
        out.append("not found on map")
    if r.get("osm_closed"):
        out.append(f"map says closed {r['osm_closed']}")
    insp = r.get("inspection") or {}
    if insp.get("closed"):
        out.append(f"inspection {insp['date']}: {insp['result']} ({insp.get('name')})")
    elif insp.get("found") is False or insp.get("stale"):
        out.append("no recent city inspection at this address (check by hand)")
    w = r.get("website") or {}
    if w and w.get("status") not in (200, 202, 301, 302, 307, 308, 403, 429):
        out.append(f"website {w.get('status') or w.get('error')}")
    if w.get("says_closed"):
        out.append("website mentions closing")
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="classics_check.json")
    ap.add_argument("--only", nargs="*")
    args = ap.parse_args(argv)
    city = load_city("chicago")
    from .config import _find_root
    root = _find_root()
    results = check_all(load_classics(root), city, set(args.only) if args.only else None)
    Path(args.out).write_text(json.dumps(results, indent=1), encoding="utf-8")
    flagged = [r for r in results if r["flags"]]
    summary = f"## Classics check: {len(results)} places, {len(flagged)} flagged\n\n| Place | Flags |\n|---|---|\n" + \
        "\n".join(f"| {r['name']} | {'; '.join(r['flags'])} |" for r in flagged)
    print(summary)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        Path(os.environ["GITHUB_STEP_SUMMARY"]).open("a", encoding="utf-8").write(summary + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
