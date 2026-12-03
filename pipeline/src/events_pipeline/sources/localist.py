"""Localist calendars (used by DePaul and many other universities and cities).

Public API, no key:  https://{host}/api/2/events?start=YYYY-MM-DD&days=N&pp=100&page=P
Docs: https://developer.localist.com/doc/api
University calendars are mostly internal (payments, class sessions, club meetings), so each
source lists the filter ids to keep (departments like a museum or music school, and event
types like Performances) with `include_filters`, found at /api/2/events/filters. Online
events, private events, and events without a public location are skipped.
Audit (2026-12-02): events.depaul.edu robots.txt allows /api (crawl-delay 1).
"""
from __future__ import annotations

import re
from datetime import datetime

from ..models import Event
from .base import Fetcher

DEFAULT_SKIP_TITLES = [r"information session", r"\bpayments?\b", r"study (session|hours)", r"\bmeeting\b",
                       r"simulation", r"\bwebinar\b", r"office hours", r"\bdeadline\b"]
HIDDEN_LOCATION = re.compile(r"sign in|tbd|tba|online|virtual|zoom", re.I)


class LocalistFetcher(Fetcher):
    name = "localist"
    min_delay_s = 2.0

    def fetch(self) -> list[Event]:
        start, end = self.window()
        params: dict = {"start": f"{start:%Y-%m-%d}", "days": min((end - start).days, 365), "pp": 100}
        ids = [i for group in (self.cfg.get("include_filters") or {}).values() for i in group]
        if ids:
            params["type[]"] = ids
            params["match"] = "any"
        events: dict[str, Event] = {}
        page = 1
        while True:
            data = self.get(f"{self.cfg['base_url'].rstrip('/')}/api/2/events", params={**params, "page": page}).json()
            for ev in self.parse_page(data):
                if self.in_window(ev):
                    events[ev.source_event_id] = ev
            info = data.get("page") or {}
            if not info.get("next_page") or page >= info.get("total", 0) // 100 + 1 or page >= 30:
                break
            page += 1
        return list(events.values())

    def parse_page(self, data: dict) -> list[Event]:
        skip_titles = [re.compile(p, re.I) for p in self.cfg.get("skip_titles", DEFAULT_SKIP_TITLES)]
        prefix = self.cfg.get("venue_prefix")
        out = []
        for wrap in data.get("events", []):
            e = wrap.get("event", {})
            title = (e.get("title") or "").strip()
            location = (e.get("location_name") or e.get("location") or "").strip()
            if (not title or e.get("private") or e.get("status") not in (None, "live")
                    or e.get("experience") == "virtual" or not location or HIDDEN_LOCATION.search(location)
                    or any(p.search(title) for p in skip_titles)):
                continue
            geo = e.get("geo") or {}
            filters = e.get("filters") or {}
            labels = [x["name"] for key in ("event_types", "departments", "event_audience")
                      for x in filters.get(key, []) if x.get("name")]
            cost = _cost(e.get("ticket_cost"))
            free = bool(e.get("free")) or cost == 0
            venue = f"{prefix} – {location}" if prefix and prefix.lower() not in location.lower() else location
            for inst_wrap in e.get("event_instances", []):
                inst = inst_wrap.get("event_instance", {})
                if not inst.get("start"):
                    continue
                start_at = datetime.fromisoformat(inst["start"])
                end_at = datetime.fromisoformat(inst["end"]) if inst.get("end") else None
                out.append(Event(
                    source=self.source_name,
                    source_event_id=f"{e['id']}-{inst.get('id')}",
                    title=title,
                    start_at=start_at,
                    end_at=end_at if end_at and end_at > start_at else None,
                    venue_name=venue,
                    address=geo.get("street") or e.get("address") or None,
                    lat=_float(geo.get("latitude")),
                    lon=_float(geo.get("longitude")),
                    price_min=0 if free else cost,
                    price_max=0 if free else cost,
                    is_free=True if free else None,
                    category=" / ".join(labels) or None,
                    url=e.get("localist_url") or e.get("url"),
                    image_url=e.get("photo_url"),
                ))
        return out


def _cost(text) -> float | None:
    if text is None:
        return None
    if re.search(r"\bfree\b", str(text), re.I):
        return 0.0
    nums = [float(n) for n in re.findall(r"\d+(?:\.\d+)?", str(text))]
    return min(nums) if nums else None


def _float(v) -> float | None:
    try:
        return float(v)
    except (TypeError, ValueError):
        return None
