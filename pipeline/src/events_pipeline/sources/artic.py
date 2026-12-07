"""Art Institute of Chicago events from its public API (api.artic.edu).

Audit (2026-12-06): public JSON API, no key, robots.txt allows it. About 30 public programs in
the next 60 days: gallery talks (some in Spanish), studio nights, family art-making,
performances. start_date carries the day; start_time / end_time carry the clock time (local).
Private events are flagged and skipped. Most programs are free with museum admission, so an event counts as free only when
admission isn't required either.
"""
from __future__ import annotations

import re
from datetime import datetime, time

from ..models import Event
from .base import Fetcher

SEARCH = "https://api.artic.edu/api/v1/events/search"
FIELDS = ("id,title,start_date,end_date,start_time,end_time,location,is_free,is_private,"
          "is_ticketed,is_admission_required,web_url,image_url,program_titles,event_type_id,short_description")
VENUE = {"name": "Art Institute of Chicago", "address": "111 S. Michigan Ave.", "lat": 41.8796, "lon": -87.6237}
PAGE = 100


def _clock(value) -> time | None:
    """'13:00', '13:00:00' or '1:00 PM' → time; anything else → None."""
    if not value:
        return None
    s = str(value).strip()
    for fmt in ("%H:%M:%S", "%H:%M", "%I:%M %p", "%I:%M%p", "%I %p"):
        try:
            return datetime.strptime(s.upper(), fmt).time()
        except ValueError:
            pass
    return None


class ArticFetcher(Fetcher):
    name = "artic"
    min_delay_s = 2.0

    def fetch(self) -> list[Event]:
        start, end = self.window()
        rows, page = [], 1
        while True:
            j = self.get(SEARCH, params={
                "query[range][start_date][gte]": start.date().isoformat(),
                "query[range][start_date][lte]": end.date().isoformat(),
                "fields": FIELDS, "limit": PAGE, "page": page,
            }).json()
            rows += j.get("data", [])
            if page >= (j.get("pagination", {}).get("total_pages") or 1) or page >= 10:
                break
            page += 1
        events = {}
        for ev in self.parse_rows(rows):
            if self.in_window(ev):
                events[ev.source_event_id] = ev
        return list(events.values())

    def parse_rows(self, rows: list[dict]) -> list[Event]:
        out = []
        for r in rows:
            title = (r.get("title") or "").strip()
            if not title or not r.get("id") or r.get("is_private") or re.match(r"members?\b", title, re.I):
                continue          # private and members-only programs
            try:
                day = datetime.fromisoformat(str(r["start_date"]).replace("Z", "+00:00")[:19]).date()
            except (KeyError, ValueError):
                continue
            t0, t1 = _clock(r.get("start_time")), _clock(r.get("end_time"))
            start_at = datetime.combine(day, t0 or time(0, 0), self.tz)
            end_at = None
            if t1:
                end_day = day
                try:
                    if r.get("end_date"):
                        end_day = datetime.fromisoformat(str(r["end_date"]).replace("Z", "+00:00")[:19]).date()
                except ValueError:
                    pass
                end_at = datetime.combine(end_day, t1, self.tz)
            elif not t0:
                end_at = datetime.combine(day, time(23, 59), self.tz)    # all day
            labels = [p for p in (r.get("program_titles") or []) if isinstance(p, str)]
            if re.search(r"\btalk|conversaci|charla|lecture", title, re.I):
                labels.append("Talk")
            # "Free" on the museum's site usually means free with admission; only call it free
            # when admission isn't required either.
            free = r.get("is_free") and not r.get("is_admission_required")
            out.append(Event(
                source=self.source_name,
                source_event_id=str(r["id"]),
                title=title,
                start_at=start_at,
                end_at=end_at if end_at and end_at > start_at else None,
                venue_name=VENUE["name"],
                address=VENUE["address"],
                lat=VENUE["lat"],
                lon=VENUE["lon"],
                is_free=True if free else None,
                price_min=0 if free else None,
                price_max=0 if free else None,
                category=" / ".join(labels) or "Museum",
                url=r.get("web_url") or f"https://www.artic.edu/events/{r['id']}",
                image_url=r.get("image_url") or None,
            ))
        return out
