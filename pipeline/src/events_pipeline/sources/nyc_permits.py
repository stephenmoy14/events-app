"""New York street events from the city's permitted-events open data (NYC Open Data tvpp-9vvx).

Audit (2026-12-06): one public dataset of approved permits, no key. Most rows aren't things to do
(youth and adult sports field bookings, lawn closures, film shoots, "Special Event" park permits
with private names), so only these types are kept: Greenmarkets and farmstands, street fairs
and festivals, parades, and plaza and open-street events. Street, plaza and open-street permits
are mostly company promotions, so they're kept only when the name says it's public (a fair, a
menorah lighting, a parade). About 60 in 60 days in winter, many more in summer. Rows have a name, local start and end, borough and a street location
("BROADWAY between WEST 113 STREET and WEST 116 STREET"), but no description and no
coordinates. Times are permit times, so a market's setup can start before it opens.
"""
from __future__ import annotations

import re
from datetime import datetime

from ..models import Event
from .base import Fetcher

DATASET = "https://data.cityofnewyork.us/resource/tvpp-9vvx.json"
DEFAULT_TYPES = ["Farmers Market", "Street Event", "Street Festival", "Parade",
                 "Plaza Event", "Plaza Partner Event", "Open Street Partner Event"]
# Permits that aren't public events even within those types: setup work, company and store
# promotions, NYSE listing events, health-outreach vans.
DEFAULT_SKIP_TITLES = [r"\bsetup\b", r"\bset up\b", r"\bload[- ]?(in|out)\b", r"\bstaging\b",
                       r"\bclean[- ]?up\b", r"\bmaintenance\b", r"\brehearsal\b", r"\bprivate\b",
                       r"\bnyse\b", r"store opening", r"\boutreach\b", r"\bactivation\b", r"\bsampling\b",
                       r"\bdisplay\b", r"\bphoto ?shoot\b", r"\bevent at\b", r"\bpress\b"]
# Street, plaza and open-street permits are mostly company promotions, so those types are kept
# only when the name says it's something the public would go to. Markets, parades and street
# festivals are kept as they are.
ALWAYS_KEEP = {"Farmers Market", "Parade", "Street Festival"}
PUBLIC_WORDS = re.compile(r"fair|festival|\bfest\b|market|bazaar|parade|block party|carnival|celebration|"
                          r"menorah|hanukkah|chanukah|christmas|tree lighting|diwali|lunar new year|kwanzaa|"
                          r"concert|dance|music|movie|film night|art walk|open streets?|halloween|"
                          r"easter|juneteenth|pride|heritage|cultural|family day|kids day|community day", re.I)
LABELS = {"Farmers Market": "Farmers Market", "Parade": "Parade", "Street Festival": "Street Festival",
          "Street Event": "Street Fair"}
PAGE = 1000


def tidy_place(raw: str) -> str:
    """'BROADWAY between WEST  113 STREET and WEST  116 ST' → 'Broadway between West 113 Street and West 116 St'."""
    s = re.sub(r"\s+", " ", raw or "").strip().rstrip(",")
    words = []
    for w in s.split(" "):
        words.append(w if w in ("between", "and", "&") else w[:1].upper() + w[1:].lower())
    return " ".join(words)


def tidy_title(raw: str) -> str:
    s = re.sub(r"\s+", " ", raw or "").strip()
    return s.title() if s.isupper() else s


class NycPermitsFetcher(Fetcher):
    name = "nyc_permits"
    min_delay_s = 1.0       # data.cityofnewyork.us robots.txt Crawl-delay: 1

    def fetch(self) -> list[Event]:
        start, end = self.window()
        types = self.cfg.get("event_types", DEFAULT_TYPES)
        where = (f"start_date_time >= '{start:%Y-%m-%dT00:00:00}' AND start_date_time < '{end:%Y-%m-%dT00:00:00}'"
                 " AND event_type in(" + ",".join("'" + t.replace("'", "''") + "'" for t in types) + ")")
        rows, offset = [], 0
        while True:
            page = self.get(DATASET, params={"$where": where, "$order": "event_id", "$limit": PAGE, "$offset": offset}).json()
            rows += page
            if len(page) < PAGE:
                break
            offset += PAGE
        events = {}
        for ev in self.parse_rows(rows):
            if self.in_window(ev):
                events[ev.source_event_id] = ev
        return list(events.values())

    def parse_rows(self, rows: list[dict]) -> list[Event]:
        skip = [re.compile(p, re.I) for p in self.cfg.get("skip_titles", DEFAULT_SKIP_TITLES)]
        out = []
        for r in rows:
            title = tidy_title(r.get("event_name", ""))
            if not title or not r.get("event_id") or any(p.search(title) for p in skip):
                continue
            if r.get("event_type") not in ALWAYS_KEEP and not PUBLIC_WORDS.search(title):
                continue
            try:
                start_at = datetime.fromisoformat(r["start_date_time"][:19]).replace(tzinfo=self.tz)
                end_at = datetime.fromisoformat(r["end_date_time"][:19]).replace(tzinfo=self.tz) if r.get("end_date_time") else None
            except (KeyError, ValueError):
                continue
            place = tidy_place(r.get("event_location", ""))
            borough = (r.get("event_borough") or "").strip()
            kind = r.get("event_type", "")
            label = LABELS.get(kind) or ("Market" if re.search(r"market|greenmarket|farmstand", title, re.I) else None)
            out.append(Event(
                source=self.source_name,
                source_event_id=str(r["event_id"]),
                title=title,
                start_at=start_at,
                end_at=end_at if end_at and end_at > start_at else None,
                venue_name=place[:120] or borough or None,
                address=", ".join(x for x in (place, borough, "NY") if x) or None,
                is_free=True if kind in ("Farmers Market", "Street Event", "Street Festival", "Parade") else None,
                category=label,
                url=f"https://nyceventpermits.nyc.gov/cems/findevents#{r['event_id']}",
            ))
        return out
