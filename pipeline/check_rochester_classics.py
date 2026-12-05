"""Temporary: find each Rochester classic on OpenStreetMap and check its website loads.

Prints a YAML-ish table of coordinates to paste into config/cities/rochester_classics.yaml.
Nominatim policy: at most 1 request a second, identifying User-Agent.
"""
from __future__ import annotations

import math
import os
import sys
import time
from pathlib import Path

import httpx
import yaml

CENTER = (44.0225, -92.4630)
UA = os.environ.get("USER_AGENT") or "EventsAppProbe/0.1 (github.com/stephenmoy14/events-app)"
client = httpx.Client(timeout=25, follow_redirects=True, headers={"User-Agent": UA})
out: list[str] = []


def say(s: str = "") -> None:
    print(s, flush=True)
    out.append(s)


def km(a, b) -> float:
    la1, lo1, la2, lo2 = map(math.radians, (*a, *b))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


def nominatim(q: str) -> list[dict]:
    time.sleep(1.1)
    r = client.get("https://nominatim.openstreetmap.org/search",
                   params={"q": q, "format": "jsonv2", "limit": 3, "countrycodes": "us", "addressdetails": 1})
    return r.json() if r.status_code == 200 else []


def full(addr: str) -> str:
    return addr if ", MN" in addr else f"{addr}, Rochester, MN"


path = Path(sys.argv[1])
classics = yaml.safe_load(path.read_text())["classics"]
say(f"# Rochester classics check · {len(classics)} places")
say("| slug | match | lat | lon | km from downtown | website |")
say("|---|---|---|---|---|---|")
for c in classics:
    match, hit = "none", None
    for how, q in (("name", f"{c['name']}, {full(c['address'])}"), ("name+city", f"{c['name']}, Rochester, MN"),
                   ("address", full(c["address"]))):
        res = nominatim(q)
        res = [x for x in res if km(CENTER, (float(x["lat"]), float(x["lon"]))) < 40]
        if res:
            match, hit = how, res[0]
            break
    web = "-"
    if c.get("website"):
        try:
            r = client.get(c["website"])
            web = str(r.status_code)
        except httpx.HTTPError as e:
            web = type(e).__name__
    if hit:
        lat, lon = float(hit["lat"]), float(hit["lon"])
        say(f"| {c['slug']} | {match}: {hit.get('display_name', '')[:60]} | {lat:.6f} | {lon:.6f} | {km(CENTER, (lat, lon)):.1f} | {web} |")
    else:
        say(f"| {c['slug']} | none | | | | {web} |")

summary = os.environ.get("GITHUB_STEP_SUMMARY")
if summary:
    Path(summary).write_text("\n".join(out) + "\n")
