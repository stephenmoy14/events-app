"""Temporary probe: how many events could a Rochester, MN page show over the next 60 days?

Counts what each candidate source has, without touching the database. Run on the
explore-sources branch; prints a summary (also to the GitHub job summary).
"""
from __future__ import annotations

import collections
import math
import os
import re
import sys
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import httpx

from events_pipeline.sources.ticketmaster import TicketmasterFetcher

TZ = ZoneInfo("America/Chicago")
CENTER = (44.0225, -92.4630)  # downtown Rochester (Peace Plaza)
RADIUS_KM = 25
DAYS = 60
UA = os.environ.get("USER_AGENT") or "EventsAppProbe/0.1 (+https://events-app-chicago.vercel.app)"
TODAY = datetime.now(TZ).replace(hour=0, minute=0, second=0, microsecond=0)
END = TODAY + timedelta(days=DAYS)

out: list[str] = []


def say(line: str = "") -> None:
    print(line, flush=True)
    out.append(line)


def km(a: tuple[float, float], b: tuple[float, float]) -> float:
    la1, lo1, la2, lo2 = map(math.radians, (*a, *b))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


client = httpx.Client(timeout=30, follow_redirects=True, headers={"User-Agent": UA})


# ---------- Ticketmaster ----------
def ticketmaster() -> None:
    say("## Ticketmaster")
    city = {"timezone": "America/Chicago", "window_days": DAYS}
    cfg = {
        "chunk_days": 7,
        "keep_states": ["MN"],
        "skip_started_before_window": True,
        "collapse_timed_entry": True,
        "skip_titles": [r"\bparking\b", r"\bgeneral admission\b", r"\bday pass\b", r"\bflex(ible)? (entry|admission)\b"],
        "params": {"latlong": f"{CENTER[0]},{CENTER[1]}", "radius": "15", "unit": "miles"},
    }
    try:
        evs = TicketmasterFetcher(city, cfg, "rochester_ticketmaster").fetch()
    except Exception as e:  # noqa: BLE001
        say(f"- failed: {e!r}")
        return
    venues = collections.Counter(e.venue_name or "?" for e in evs)
    days = collections.Counter(e.start_at.astimezone(TZ).date() for e in evs)
    say(f"- **{len(evs)} events** in {DAYS} days ({len(evs) / DAYS:.1f} a day; {len(days)} of {DAYS} days have any)")
    for v, n in venues.most_common(12):
        say(f"  - {v}: {n}")
    for e in sorted(evs, key=lambda e: e.start_at)[:15]:
        say(f"  - sample: {e.start_at.astimezone(TZ):%b %d} · {e.title} · {e.venue_name}")


# ---------- Eventbrite ----------
def eventbrite() -> None:
    say("## Eventbrite")
    token = os.environ.get("EVENTBRITE_TOKEN")
    ids: list[str] = []
    for page in range(1, 9):
        url = f"https://www.eventbrite.com/d/mn--rochester/all-events/?page={page}"
        try:
            r = client.get(url)
        except httpx.HTTPError as e:
            say(f"- discover page {page}: {e!r}")
            break
        found = re.findall(r"/e/[a-z0-9-]*?-(\d{9,14})", r.text) + re.findall(r'"eventbrite_event_id"\s*:\s*"(\d+)"', r.text)
        new = [i for i in dict.fromkeys(found) if i not in ids]
        say(f"- discover page {page}: HTTP {r.status_code}, {len(new)} new event ids")
        if not new:
            break
        ids += new
    if not token or not ids:
        say(f"- {len(ids)} ids found; token set: {bool(token)}")
        return
    near, far, junk = [], 0, []
    orgs: collections.Counter[str] = collections.Counter()
    org_ids: dict[str, str] = {}
    for eid in ids[:220]:
        r = client.get(f"https://www.eventbriteapi.com/v3/events/{eid}/", params={"expand": "venue,organizer"},
                       headers={"Authorization": f"Bearer {token}"})
        if r.status_code != 200:
            continue
        ev = r.json()
        start = datetime.fromisoformat(ev["start"]["utc"].replace("Z", "+00:00"))
        if not (TODAY <= start.astimezone(TZ) < END):
            continue
        v = ev.get("venue") or {}
        try:
            d = km(CENTER, (float(v["latitude"]), float(v["longitude"])))
        except (KeyError, TypeError, ValueError):
            d = 999
        if ev.get("online_event") or d > RADIUS_KM:
            far += 1
            continue
        name = ev["name"]["text"]
        org = (ev.get("organizer") or {}).get("name") or "?"
        # Out-of-town training sellers that list "1-day workshops" in every city.
        if re.search(r"(workshop|training|certification|bootcamp|masterclass)\b.*\|?\s*rochester", name, re.I) or \
           re.search(r"for venue details", (v.get("name") or ""), re.I):
            junk.append(name)
            continue
        near.append((start, name, v.get("name"), org))
        orgs[org] += 1
        org_ids[org] = str((ev.get("organizer") or {}).get("id"))
    say(f"- of {len(ids)} listings checked: **{len(near)} real local events** in {DAYS} days, "
        f"{len(junk)} training-seller listings, {far} online or out of town")
    say("- organizers (count, id):")
    for o, n in orgs.most_common(25):
        say(f"  - {o}: {n} ({org_ids[o]})")
    for s, n, v, o in sorted(near)[:12]:
        say(f"  - sample: {s.astimezone(TZ):%b %d} · {n} · {v}")


# ---------- Rochester Public Library (LibraryMarket / LibraryCalendar) ----------
def library() -> None:
    say("## Rochester Public Library")
    base = "https://rochesterpubliclibrary.librarymarket.com"
    for path in ("/events/feed/json", "/events/feed/ical", "/feeds/events.json", "/events/upcoming/feed"):
        try:
            r = client.get(base + path)
            say(f"- {path}: HTTP {r.status_code}, {r.headers.get('content-type', '')[:40]}, {len(r.content)} bytes")
        except httpx.HTTPError as e:
            say(f"- {path}: {e!r}")
    pat = re.compile(r"(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\w+ \d{1,2}, \d{4}) at")
    dates: list[datetime] = []
    for page in range(0, 25):
        r = client.get(f"{base}/events/list", params={"page": page})
        if r.status_code != 200:
            say(f"- list page {page}: HTTP {r.status_code}")
            break
        found = [datetime.strptime(m.group(2), "%B %d, %Y").replace(tzinfo=TZ) for m in pat.finditer(r.text)]
        if not found:
            break
        dates += found
        if max(found) >= END:
            break
    inwin = [d for d in dates if TODAY <= d < END]
    say(f"- **{len(inwin)} events** in {DAYS} days from the list pages ({len(inwin) / DAYS:.1f} a day)")


# ---------- Rochester Local (community calendar) ----------
def rochester_local() -> None:
    say("## Rochester Local (rochesterlocal.com)")
    base = "https://rochesterlocal.com"
    try:
        r = client.get(f"{base}/wp-json/tribe/events/v1/events",
                       params={"per_page": 50, "start_date": TODAY.strftime("%Y-%m-%d"), "end_date": END.strftime("%Y-%m-%d")})
        if r.status_code == 200 and "total" in r.text:
            j = r.json()
            say(f"- Tribe events API works: **{j.get('total')} events** in {DAYS} days ({j.get('total_pages')} pages)")
            for e in j.get("events", [])[:10]:
                say(f"  - sample: {e.get('start_date', '')[:10]} · {e.get('title')} · {(e.get('venue') or {}).get('venue', '')}")
        else:
            say(f"- Tribe events API: HTTP {r.status_code}")
    except httpx.HTTPError as e:
        say(f"- Tribe events API: {e!r}")
    for path in ("/calendar/?ical=1", "/robots.txt"):
        try:
            r = client.get(base + path)
            body = r.text[:300].replace("\n", " ") if path.endswith(".txt") else f"{r.text.count('BEGIN:VEVENT')} VEVENTs"
            say(f"- {path}: HTTP {r.status_code} · {body}")
        except httpx.HTTPError as e:
            say(f"- {path}: {e!r}")


# ---------- Experience Rochester (visitor bureau) and others ----------
def others() -> None:
    say("## Other calendars (reachability only)")
    for url in (
        "https://www.experiencerochestermn.com/events/",
        "https://www.experiencerochestermn.com/wp-json/tribe/events/v1/events?per_page=1",
        "https://www.rochestermn.gov/calendar",
        "https://www.mayociviccenter.com/events",
        "https://www.rochesterciviccenter.com/events",
        "https://www.historycenteroc.org/events/?ical=1",
        "https://www.rochesterartcenter.org/wp-json/tribe/events/v1/events?per_page=1",
        "https://www.chateautheatre.org/events",
    ):
        try:
            r = client.get(url)
            extra = ""
            if "tribe" in url and r.status_code == 200:
                try:
                    extra = f" · total {r.json().get('total')}"
                except ValueError:
                    pass
            if "ical" in url:
                extra = f" · {r.text.count('BEGIN:VEVENT')} VEVENTs"
            say(f"- {url}: HTTP {r.status_code}{extra}")
        except httpx.HTTPError as e:
            say(f"- {url}: {type(e).__name__}")


if __name__ == "__main__":
    say(f"# Rochester, MN probe · {TODAY:%b %d, %Y} + {DAYS} days")
    for step in (ticketmaster, eventbrite, library, rochester_local, others):
        try:
            step()
        except Exception as e:  # noqa: BLE001
            say(f"- {step.__name__} crashed: {e!r}")
        say()
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a") as f:
            f.write("\n".join(out) + "\n")
    sys.exit(0)
