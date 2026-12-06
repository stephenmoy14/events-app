"""Library events from LibraryMarket (LibraryCalendar), e.g. Rochester (MN) Public Library.

Feed: https://<library>.librarymarket.com/events/feed/json
Audit (2026-12-05, Rochester): one public JSON list of ~380 upcoming events reaching two years
out, no key, no paging. Each item has title, url, start_date/end_date in the library's local
time (with a "timezone" field), branch and room as {id: name} maps, program_type and age_group
labels, an optional offsite_address, and an image. Library programs are free.
"""
from __future__ import annotations

import re
from datetime import datetime
from zoneinfo import ZoneInfo

from ..models import Event
from .base import Fetcher

FEED = "https://{library}.librarymarket.com/events/feed/json"
# Recurring groups that aren't things to do for the public at large.
DEFAULT_SKIP_TITLES = [r"\bsupport group\b", r"\bpeer recovery\b", r"\bboard meeting\b", r"\bclosed\b"]
KIDS = re.compile(r"\b(youth|kids?|children|ages 0|baby|toddler|preschool)\b", re.I)
TEENS = re.compile(r"\bteens?\b", re.I)


def _names(value) -> list[str]:
    """{"80": "Downtown Branch"} → ["Downtown Branch"]; [] or None → []."""
    if isinstance(value, dict):
        return [str(v).strip() for v in value.values() if str(v).strip()]
    return []


class LibraryMarketFetcher(Fetcher):
    name = "librarymarket"
    min_delay_s = 5.0

    def fetch(self) -> list[Event]:
        rows = self.get(FEED.format(library=self.cfg["library"])).json()
        events = {}
        for ev in self.parse_rows(rows if isinstance(rows, list) else []):
            if self.in_window(ev):
                events[ev.source_event_id] = ev
        return list(events.values())

    def parse_rows(self, rows: list[dict]) -> list[Event]:
        skip = [re.compile(p, re.I) for p in self.cfg.get("skip_titles", DEFAULT_SKIP_TITLES)]
        venue = self.cfg.get("venue") or {}
        out = []
        for r in rows:
            title = (r.get("title") or "").strip()
            if not title or not r.get("id") or not r.get("url") or any(p.search(title) for p in skip):
                continue
            if r.get("public") is False or r.get("published") is False:
                continue
            if r.get("online_address") and not r.get("offsite_address") and not _names(r.get("branch")):
                continue          # online only
            tz = ZoneInfo(r.get("timezone") or self.city["timezone"])
            try:
                start_at = datetime.fromisoformat(r["start_date"]).replace(tzinfo=tz)
            except (KeyError, TypeError, ValueError):
                continue
            try:
                end_at = datetime.fromisoformat(r["end_date"]).replace(tzinfo=tz) if r.get("end_date") else None
            except ValueError:
                end_at = None

            labels = _names(r.get("program_type"))
            ages = " ".join(_names(r.get("age_group")))
            if KIDS.search(ages):
                labels.append("Kids")       # → family, unless a clearer label says otherwise
            elif TEENS.search(ages):
                labels.append("Teens")

            offsite = (r.get("offsite_address") or "").strip() if isinstance(r.get("offsite_address"), str) else ""
            if offsite:
                venue_name, address, lat, lon = offsite.split(",")[0].strip(), offsite, None, None
            else:
                venue_name = venue.get("name") or (_names(r.get("branch")) or [None])[0]
                address, lat, lon = venue.get("address"), venue.get("lat"), venue.get("lon")

            out.append(Event(
                source=self.source_name,
                source_event_id=str(r["id"]),
                title=title,
                start_at=start_at,
                end_at=end_at if end_at and end_at > start_at else None,
                venue_name=venue_name,
                address=address,
                lat=lat,
                lon=lon,
                is_free=True,
                price_min=0,
                price_max=0,
                category=" / ".join(labels) or None,
                url=r["url"].replace("http://", "https://", 1),
                image_url=(r.get("image") or "").replace("http://", "https://", 1) or None,
            ))
        return out
