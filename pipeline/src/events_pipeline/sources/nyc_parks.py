"""NYC Parks public events, from NYC Open Data (Socrata).

Dataset "NYC Parks Events Listing – Upcoming 14 Days" (w3wp-dpdi), refreshed daily:
    https://data.cityofnewyork.us/resource/w3wp-dpdi.json
Audit (2026-12-04): ~640 rows for the next two weeks. About a third are drop-in exercise
classes (Shape Up NYC, yoga, dance classes, swim); we skip those the way Chicago skips weekly
park classes. The rest are tours, art, nature walks with the Urban Park Rangers, volunteer days,
kids' programs and holiday events. nycgovparks.org blocks automated requests, but the open
data portal is meant for this. No key needed. Times are New York wall-clock without an offset.
There's no price column: Parks events are nearly all free, so we mark an event free only when
its description says so and leave the rest unknown.
"""
from __future__ import annotations

import html
import re
from datetime import datetime

from ..models import Event
from .base import Fetcher

DATASET = "https://data.cityofnewyork.us/resource/w3wp-dpdi.json"
PAGE = 1000

# Recurring drop-in classes, not one-off events.
DEFAULT_SKIP_LABELS = ["Exercise Classes", "Shape Up NYC", "Dance Classes", "Yoga & Pilates Classes",
                       "Swimming/Aquatics", "Running/Jogging"]
# Labels that say who runs it or how it's run, not what it is.
NOISE_LABELS = {"it's my park", "accessible activities", "recreation center programming", "urban park rangers",
                "waterfront", "best for kids"}
FREE = re.compile(r"\bfree\b", re.I)
NOT_FREE = re.compile(r"\$\s?\d|\bfee\b|\btickets? (?:are|cost)\b", re.I)


def _local(value: str | None, tz) -> datetime | None:
    if not value:
        return None
    return datetime.fromisoformat(value[:19]).replace(tzinfo=tz)


def _coords(value: str | None) -> tuple[float | None, float | None]:
    try:
        lat, lon = (float(x) for x in (value or "").split(",")[:2])
        return lat, lon
    except ValueError:
        return None, None


class NycParksFetcher(Fetcher):
    name = "nyc_parks"
    min_delay_s = 2.0

    def fetch(self) -> list[Event]:
        events: dict[str, Event] = {}
        offset = 0
        while True:
            rows = self.get(DATASET, params={"$order": "starttime, guid", "$limit": PAGE, "$offset": offset}).json()
            for ev in self.parse_rows(rows):
                if self.in_window(ev):
                    events[ev.source_event_id] = ev
            if len(rows) < PAGE:
                break
            offset += PAGE
        return list(events.values())

    def parse_rows(self, rows: list[dict]) -> list[Event]:
        skip = {s.lower() for s in self.cfg.get("skip_labels", DEFAULT_SKIP_LABELS)}
        out = []
        for r in rows:
            title = html.unescape((r.get("title") or "").strip())
            labels = [p.strip() for p in (r.get("categories") or "").split("|") if p.strip()]
            if not title or not r.get("guid") or any(lab.lower() in skip for lab in labels):
                continue
            start_at = _local(r.get("starttime"), self.tz)
            if start_at is None:
                continue
            end_at = _local(r.get("endtime"), self.tz)
            lat, lon = _coords(r.get("coordinates"))
            desc = html.unescape(r.get("description") or "")
            free = True if FREE.search(desc) and not NOT_FREE.search(desc) else None
            park = (r.get("parknames") or "").split(",")[0].strip() or None
            out.append(Event(
                source=self.source_name,
                source_event_id=str(r["guid"]),
                title=title,
                start_at=start_at,
                end_at=end_at if end_at and end_at > start_at else None,
                venue_name=park,
                address=r.get("location") or None,
                lat=lat,
                lon=lon,
                is_free=free,
                price_min=0 if free else None,
                price_max=0 if free else None,
                category=" / ".join(lab for lab in labels if lab.lower() not in NOISE_LABELS) or None,
                url=((r.get("link") or {}).get("url") or "https://www.nycgovparks.org/events").replace("http://", "https://", 1),
                image_url=((r.get("image") or {}).get("url") or "").replace("http://", "https://", 1) or None,
            ))
        return out
