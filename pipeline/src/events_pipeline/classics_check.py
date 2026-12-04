"""Check the Chicago Classics list against public data. Used for the first draft and,
later, as the weekly closure check. Flags only; it never changes a status by itself.

For each classic:
  1. Find it on OpenStreetMap (Nominatim): coordinates, the community area they fall in,
     and any sign OSM marks it closed (disused:*, was:*, end_date, "closed" in the name).
  2. Restaurants and bars: the latest city food inspection at that address.
     Chicago: "Out of Business" or "Business Not Located" is the strongest free closure signal.
     New York (DOHMH): a recent "Establishment Closed by DOHMH" means closed for now by the
     health department; no inspection in two years suggests it may have closed.
  3. Website: does it still load?

    python -m events_pipeline.classics_check [--out classics_check.json] [--save]

With --save (the weekly run): writes last_checked and the closure flags to the classics table
and lists open visitor reports. Exits with code 2 when there's something NEW to look at (a
closure flag that wasn't there last week, or a report from the past week), so GitHub emails
you about that run; quiet weeks pass silently.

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
NY_INSPECTIONS = "https://data.cityofnewyork.us/resource/43nn-pn8j.json"
NY_CLOSED_DAYS = 60      # a DOHMH closure older than this has usually been lifted
NY_STALE_DAYS = 730      # restaurants are inspected at least yearly
NY_BORO = {"manhattan": "Manhattan", "new york": "Manhattan", "brooklyn": "Brooklyn", "queens": "Queens",
           "bronx": "Bronx", "the bronx": "Bronx", "staten island": "Staten Island"}
NY_QUEENS_TOWNS = {"flushing", "astoria", "long island city", "jackson heights", "forest hills", "corona", "woodhaven",
                   "ridgewood", "elmhurst", "sunnyside", "howard beach", "rockaway beach", "far rockaway", "jamaica",
                   "bayside", "college point", "kew gardens", "rego park", "maspeth", "middle village", "woodside"}
UA = os.environ.get("USER_AGENT", "ChicagoEventsApp/0.1 (github.com/stephenmoy14/events-app)")
CLOSED_RESULTS = {"out of business", "business not located"}
RECENT_DAYS = 548   # an "Out of Business" older than ~18 months is usually a previous owner
FOOD_TYPES = {"eat", "drink"}


def load_classics(root: Path, city: str = "chicago") -> list[dict]:
    from .classics import load as _load
    raw = yaml.safe_load((root / "config" / "cities" / f"{city}_classics.yaml").read_text(encoding="utf-8"))
    return raw["classics"] if raw else _load(root, city)


CITY_SUFFIX = {"chicago": "Chicago, IL", "ny": "New York, NY"}


def full_address(c: dict, city: str = "chicago") -> str:
    a = c["address"]
    return a if re.search(r",\s*[A-Z]{2}\b", a) else f"{a}, {CITY_SUFFIX.get(city, 'Chicago, IL')}"


class Checker:
    def __init__(self, city: str = "chicago"):
        self.city = city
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
        by_name = self._nominatim(f"{c['name']}, {full_address(c, self.city)}")
        hit = by_name[0] if by_name else None
        if hit is None:
            by_addr = self._nominatim(full_address(c, self.city))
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

    def inspection_ny(self, c: dict) -> dict | None:
        """Latest NYC health inspection at the address. "1000 Surf Ave, Brooklyn, NY" style."""
        parts = [p.strip() for p in c["address"].split(",")]
        m = re.match(r"([\d-]+)\s+(?:([NSEW])\.?\s+)?(.+)$", parts[0])
        if not m:
            return None
        building, street = m.group(1), m.group(3)
        town = parts[1].lower() if len(parts) > 1 else "manhattan"
        boro = NY_BORO.get(town) or ("Queens" if town in NY_QUEENS_TOWNS else None)
        words = [w for w in re.findall(r"[A-Za-z0-9']+", street) if w.lower() not in ("st", "street", "ave", "avenue", "the")]
        if not words:
            return None
        key = re.sub(r"(\d+)(st|nd|rd|th)$", r"\1", words[0].upper(), flags=re.I)
        where = f"building = '{building}' and upper(street) like '%{key.replace(chr(39), chr(39) * 2)}%'"
        if boro:
            where += f" and boro = '{boro}'"
        params = {"$where": where, "$order": "inspection_date DESC", "$limit": 5,
                  "$select": "dba,building,street,boro,inspection_date,action"}
        try:
            for attempt in range(3):
                r = self.http.get(NY_INSPECTIONS, params=params)
                if r.status_code not in (429, 500, 502, 503, 504):
                    break
                time.sleep(5 * (attempt + 1))
            if r.status_code != 200:
                # The open data server failing tells us nothing about the restaurant.
                return {"error": r.status_code, "where": where}
            rows = [x for x in r.json() if not x.get("inspection_date", "").startswith("1900")]
        except (httpx.HTTPError, ValueError) as exc:
            return {"error": type(exc).__name__}
        if not rows:
            return {"found": False}
        latest = rows[0]
        date = (latest.get("inspection_date") or "")[:10]
        from datetime import date as _d
        age = (_d.today() - _d.fromisoformat(date)).days if date else 9999
        action = latest.get("action") or ""
        closed_now = bool(re.search(r"\b(re-)?closed by DOHMH", action, re.I)) and age <= NY_CLOSED_DAYS
        return {"found": True, "name": latest.get("dba"), "date": date, "result": action[:80],
                "closed": closed_now, "stale": age > NY_STALE_DAYS}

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
    slug = city.get("city", "chicago")
    ck = Checker(slug)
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
            res["inspection"] = ck.inspection(c) if slug == "chicago" else ck.inspection_ny(c) if slug == "ny" else None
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
        out.append("note: not found on map")
    if r.get("osm_closed"):
        out.append(f"map says closed {r['osm_closed']}")
    insp = r.get("inspection") or {}
    if insp.get("closed"):
        out.append(f"inspection {insp['date']}: {insp['result']} ({insp.get('name')})")
    elif insp.get("found") is False or insp.get("stale"):
        out.append("note: no recent city inspection at this address")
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
    ap.add_argument("--save", action="store_true", help="write results to the database (weekly run)")
    ap.add_argument("--city", default="chicago")
    args = ap.parse_args(argv)
    city = load_city(args.city)
    from .config import _find_root
    root = _find_root()
    results = check_all(load_classics(root, args.city), city, set(args.only) if args.only else None)
    Path(args.out).write_text(json.dumps(results, indent=1), encoding="utf-8")
    alerts = {r["slug"]: [f for f in r["flags"] if not f.startswith("note:")] for r in results}
    flagged = [r for r in results if alerts[r["slug"]]]
    new_flags, reports = [], []
    if args.save:
        new_flags, reports = save(results, alerts)
    lines = [f"## Classics check: {len(results)} places, {len(flagged)} with closure signals"]
    if new_flags:
        lines += ["", f"### New this week ({len(new_flags)}): needs a look", ""] + [f"- **{n}**: {f}" for n, f in new_flags]
    if reports:
        lines += ["", f"### Open visitor reports ({len(reports)})", "", "| Place | Report | Note | Sent |", "|---|---|---|---|"]
        lines += [f"| {r['name']} | {r['kind'].replace('_', ' ')} | {(r['note'] or '').replace('|', '/')[:120]} | {r['created_at']:%b %d} |" for r in reports]
    if flagged:
        lines += ["", "### All closure signals", "", "| Place | Signals |", "|---|---|"]
        lines += [f"| {r['name']} | {'; '.join(alerts[r['slug']])} |" for r in flagged]
    lines += ["", "To act on one: Supabase → Table Editor → classics → set status (and a note). "
              "Mark reports done in classic_reports → resolved."]
    summary = "\n".join(lines)
    print(summary)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        Path(os.environ["GITHUB_STEP_SUMMARY"]).open("a", encoding="utf-8").write(summary + "\n")
    fresh_reports = [r for r in reports if r["fresh"]]
    if args.save and (new_flags or fresh_reports):
        print(f"::warning::{len(new_flags)} new closure signal(s), {len(fresh_reports)} new report(s): see the run summary")
        return 2
    return 0


def save(results: list[dict], alerts: dict[str, list[str]]) -> tuple[list[tuple[str, str]], list[dict]]:
    """Writes last_checked + flags; returns (new flags since last week, open reports)."""
    from . import db

    conn = db.connect()
    if conn.execute("select to_regclass('public.classic_reports')").fetchone()[0] is None:
        print("::warning::run migration 0016 to save check results and collect reports")
        return [], []
    before = dict(conn.execute("select slug, check_flags from classics where slug = any(%s)",
                               ([r["slug"] for r in results],)).fetchall())
    new_flags = []
    for r in results:
        flags = alerts[r["slug"]]
        old = set(before.get(r["slug"]) or [])
        new_flags += [(r["name"], f) for f in flags if f not in old]
        conn.execute("update classics set last_checked = current_date, check_flags = %s where slug = %s",
                     (flags, r["slug"]))
    rows = conn.execute(
        """select c.name, r.kind, r.note, r.created_at, r.created_at > now() - interval '8 days'
           from classic_reports r join classics c using (slug)
           where not r.resolved and c.slug = any(%s) order by r.created_at desc limit 50""",
        ([r["slug"] for r in results],)).fetchall()
    conn.commit()
    reports = [{"name": n, "kind": k, "note": note, "created_at": t, "fresh": fresh} for n, k, note, t, fresh in rows]
    return new_flags, reports


if __name__ == "__main__":
    sys.exit(main())
