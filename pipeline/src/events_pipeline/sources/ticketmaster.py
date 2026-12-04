"""Ticketmaster Discovery API v2.

Docs: https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2/
Free key: 5,000 calls/day, 5 req/s. Deep paging caps at 1,000 results per query
(size * page < 1000), so the window is split into chunks: a week in Chicago, a day in
New York (250–400 events a day). `chunk_days` in the city config sets it. `keep_states`
drops venues in other states that a radius search picks up (New Jersey, for New York).
`skip_titles` (regexes) drops listings that aren't events, such as flexible-entry
attraction tickets and stadium tours; `skip_started_before_window` drops season-long
passes that began months ago. `collapse_timed_entry` turns an attraction's 15-minute
slots into one listing per day.
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

from ..config import env
from ..models import Event
from .base import Fetcher

BASE = "https://app.ticketmaster.com/discovery/v2/events.json"
PAGE_SIZE = 200
CHUNK_DAYS = 7


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class TicketmasterFetcher(Fetcher):
    name = "ticketmaster"
    min_delay_s = 0.25

    def fetch(self) -> list[Event]:
        key = env("TICKETMASTER_API_KEY")
        if not key:
            raise RuntimeError("TICKETMASTER_API_KEY is not set")
        start, end = self.window()
        events: dict[str, Event] = {}
        chunk_start = start
        while chunk_start < end:
            chunk_end = min(chunk_start + timedelta(days=int(self.cfg.get("chunk_days", CHUNK_DAYS))), end)
            for raw in self._pages(key, chunk_start, chunk_end):
                ev = self.parse(raw)
                if ev and self._state_ok(raw) and self._wanted(ev, start):
                    events[ev.source_event_id] = ev
            chunk_start = chunk_end
        out = list(events.values())
        return self.collapse_timed_entry(out) if self.cfg.get("collapse_timed_entry") else out

    def collapse_timed_entry(self, events: list[Event]) -> list[Event]:
        """Timed-entry attractions list every 15-minute slot as its own event (a balloon
        museum: 40 a day). Three or more listings of the same thing at the same place on one
        day become one, from the first slot to the last. Two a day (a matinee and an evening
        show) stay as they are."""
        groups: dict[tuple, list[Event]] = {}
        for ev in events:
            key = (ev.title.strip().lower(), (ev.venue_name or "").lower(), ev.start_at.astimezone(self.tz).date())
            groups.setdefault(key, []).append(ev)
        out = []
        for evs in groups.values():
            if len(evs) < 3:
                out.extend(evs)
                continue
            evs.sort(key=lambda e: e.start_at)
            last = max((e.end_at or e.start_at) for e in evs)
            out.append(evs[0].model_copy(update={"end_at": last if last > evs[0].start_at else None}))
        return out

    def _pages(self, key: str, start: datetime, end: datetime):
        page = 0
        while True:
            params = {
                "apikey": key,
                **self.cfg.get("params", {}),
                "startDateTime": _iso(start),
                "endDateTime": _iso(end),
                "size": PAGE_SIZE,
                "page": page,
                "sort": "date,asc",
            }
            data = self.get(BASE, params=params).json()
            yield from data.get("_embedded", {}).get("events", [])
            info = data.get("page", {})
            page += 1
            if page >= info.get("totalPages", 0) or (page + 1) * PAGE_SIZE > 1000:
                break

    def _wanted(self, ev: Event, window_start: datetime) -> bool:
        if any(re.search(p, ev.title, re.I) for p in self.cfg.get("skip_titles", [])):
            return False
        if self.cfg.get("skip_started_before_window") and ev.start_at < window_start - timedelta(days=1):
            return False
        return True

    def _state_ok(self, raw: dict) -> bool:
        keep = self.cfg.get("keep_states")
        if not keep:
            return True
        venue = (raw.get("_embedded", {}).get("venues") or [{}])[0]
        return (venue.get("state") or {}).get("stateCode") in keep

    def parse(self, raw: dict) -> Event | None:
        """Turn one Discovery API event into an Event. Returns None for TBA/unusable rows."""
        start_info = raw.get("dates", {}).get("start", {})
        start_at = self._dt(start_info)
        if start_at is None:
            return None
        end_at = self._dt(raw.get("dates", {}).get("end", {}))

        venue = (raw.get("_embedded", {}).get("venues") or [{}])[0]
        loc = venue.get("location") or {}
        prices = raw.get("priceRanges") or []
        cls = (raw.get("classifications") or [{}])[0]
        images = sorted(raw.get("images") or [], key=lambda i: i.get("width", 0), reverse=True)

        return Event(
            source=self.source_name,
            source_event_id=raw["id"],
            title=raw["name"],
            start_at=start_at,
            end_at=end_at,
            venue_name=venue.get("name"),
            address=(venue.get("address") or {}).get("line1"),
            lat=float(loc["latitude"]) if loc.get("latitude") else None,
            lon=float(loc["longitude"]) if loc.get("longitude") else None,
            price_min=min((p["min"] for p in prices if "min" in p), default=None),
            price_max=max((p["max"] for p in prices if "max" in p), default=None),
            category=" / ".join(filter(None, [
                (cls.get("segment") or {}).get("name"),
                g if (g := (cls.get("genre") or {}).get("name")) not in (None, "Undefined") else None,
            ])) or None,
            url=raw["url"],
            image_url=images[0]["url"] if images else None,
        )

    def _dt(self, info: dict) -> datetime | None:
        if info.get("dateTBD") or info.get("dateTBA"):
            return None
        if info.get("dateTime"):
            return datetime.fromisoformat(info["dateTime"].replace("Z", "+00:00"))
        if info.get("localDate"):
            t = info.get("localTime", "00:00:00")
            return datetime.fromisoformat(f"{info['localDate']}T{t}").replace(tzinfo=self.tz)
        return None
