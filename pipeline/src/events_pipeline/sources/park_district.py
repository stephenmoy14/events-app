"""Chicago Park District events, from the city's open data portal (Socrata).

Dataset "Chicago Park District Activities" (tn7v-6rnw), refreshed daily:
    https://data.cityofchicago.org/resource/tn7v-6rnw.json
Audit (2026-12-02): ~15,000 rows, but only type = 'Event' rows are one-off events (~275:
holiday flower shows, tree lightings, Jazz City, skating with Santa…). The rest are weekly
classes and leagues, which we skip. robots.txt allows the API (crawl-delay 1). No key needed.
Times are Chicago wall-clock without an offset.
"""
from __future__ import annotations

import re
from datetime import datetime

from ..models import Event
from .base import Fetcher

DATASET = "https://data.cityofchicago.org/resource/tn7v-6rnw.json"
PAGE = 1000

# Labels that describe the program, not the kind of event.
NOISE_LABELS = {"night out in the parks"}
# Seasonal labels say when, not what: they go first so the specific label ("Music") wins
# (the category matcher reads labels from the last one back).
SEASONAL_LABELS = {"holidays", "winter holidays", "black history month", "bunny events", "festivals"}
DEFAULT_SKIP_CATEGORIES = ["Out of School Programs"]          # after-school sessions for enrolled kids
DEFAULT_SKIP_TITLES = [r"first responder", r"\bstaff\b", r"internal"]  # restricted audiences


def _local(value: str | None, tz) -> datetime | None:
    if not value:
        return None
    return datetime.fromisoformat(value[:19]).replace(tzinfo=tz)


class ParkDistrictFetcher(Fetcher):
    name = "park_district"
    min_delay_s = 2.0

    def fetch(self) -> list[Event]:
        start, end = self.window()
        where = (f"type = 'Event' AND end_date >= '{start:%Y-%m-%dT00:00:00}' "
                 f"AND start_date < '{end:%Y-%m-%dT00:00:00}'")
        events: dict[str, Event] = {}
        offset = 0
        while True:
            rows = self.get(DATASET, params={"$where": where, "$order": "start_date, activity_id",
                                             "$limit": PAGE, "$offset": offset}).json()
            for ev in self.parse_rows(rows):
                if self.in_window(ev):
                    events[ev.source_event_id] = ev
            if len(rows) < PAGE:
                break
            offset += PAGE
        return list(events.values())

    def parse_rows(self, rows: list[dict]) -> list[Event]:
        skip_cats = [c.lower() for c in self.cfg.get("skip_categories", DEFAULT_SKIP_CATEGORIES)]
        skip_titles = [re.compile(p, re.I) for p in self.cfg.get("skip_titles", DEFAULT_SKIP_TITLES)]
        out = []
        for r in rows:
            if r.get("type", "Event") != "Event" or (r.get("event_cancelled") or "N").upper().startswith("Y"):
                continue
            title = (r.get("title") or "").strip()
            raw_cat = (r.get("category") or "").replace("&amp;", "&")
            if not title or any(s in raw_cat.lower() for s in skip_cats) or any(p.search(title) for p in skip_titles):
                continue
            start_at = _local(r.get("start_date"), self.tz)
            if start_at is None:
                continue
            end_at = _local(r.get("end_date"), self.tz)
            labels = [p.strip() for p in raw_cat.split(",") if p.strip() and p.strip().lower() not in NOISE_LABELS]
            labels.sort(key=lambda lab: lab.lower() not in SEASONAL_LABELS)   # stable: seasonal first
            fee = _number(r.get("fee"))
            lat, lon = _number(r.get("latitude")), _number(r.get("longitude"))
            out.append(Event(
                source=self.source_name,
                source_event_id=str(r["activity_id"]),
                title=title,
                start_at=start_at,
                end_at=end_at if end_at and end_at > start_at else None,
                venue_name=r.get("location_facility") or None,
                address=r.get("address") or None,
                lat=lat,
                lon=lon,
                price_min=fee,
                price_max=fee,
                is_free=fee == 0 if fee is not None else None,
                category=" / ".join(labels) or None,
                url=(r.get("information_link") or {}).get("url")
                    or f"https://www.chicagoparkdistrict.com/events",
            ))
        return out


def _number(v) -> float | None:
    try:
        return float(v)
    except (TypeError, ValueError):
        return None
