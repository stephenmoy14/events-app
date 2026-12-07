"""Events from a Simpleview visitor-bureau site, read the ordinary way: the public sitemap lists
every event page, and each page is fetched like a browser would (e.g. Experience Rochester).

Audit (2026-12-06, experiencerochestermn.com): robots.txt allows everything except a counter
path, with Crawl-delay: 2, and names the sitemap. The sitemap lists ~136 event pages
(/event/<slug>/<id>/) with a lastmod date. Each page shows Dates, Recurrence, Location,
Address, Time and Price as text, and carries the same fields as JSON (startDate, endDate,
recurType, startTime, endTime, location, address1, city, latitude, longitude, admission).
The site's own event search goes through a token-protected API, which isn't used here.

Recurring events are expanded into dates inside the window (exhibitions and open hours that
recur daily for weeks stay one listing spanning the stretch):
  - a list of dates ("12/4/2026, 12/5/2026")
  - "Recurring weekly on Wednesday" (or several days) between the start and end dates
  - "Recurring daily"
  - one date, or a date range with no recurrence (one listing spanning the range)
Anything else falls back to the page's next date.
"""
from __future__ import annotations

import html as htmllib
import re
from datetime import date, datetime, time, timedelta

from ..models import Event
from .base import Fetcher

WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
MAX_PER_PAGE = 60


def _text_lines(page: str) -> list[str]:
    body = re.sub(r"<script.*?</script>|<style.*?</style>", " ", page, flags=re.S | re.I)
    txt = re.sub(r"<[^>]+>", "\n", body)
    return [htmllib.unescape(line).strip() for line in txt.splitlines() if line.strip()]


def _field(lines: list[str], label: str) -> str | None:
    """The line after 'Label:' in the page's detail block."""
    for i, line in enumerate(lines[:-1]):
        if line.lower() == label.lower() + ":":
            return lines[i + 1]
    return None


def _json(page: str, key: str) -> str | None:
    m = re.search(r'"%s"\s*:\s*("(?:[^"\\]|\\.)*"|-?[0-9.]+)' % re.escape(key), page)
    if not m:
        return None
    v = m.group(1)
    return htmllib.unescape(v[1:-1].replace('\\"', '"').replace("\\/", "/")) if v.startswith('"') else v


def _meta(page: str, prop: str) -> str | None:
    m = re.search(r'<meta (?:property|name)="%s" content="([^"]*)"' % re.escape(prop), page)
    return htmllib.unescape(m.group(1)).strip() if m else None


def _clock(value: str | None) -> time | None:
    if not value:
        return None
    for fmt in ("%H:%M:%S", "%H:%M", "%I:%M %p"):
        try:
            return datetime.strptime(value.strip().upper(), fmt).time()
        except ValueError:
            pass
    return None


def _day(value: str | None, tz=None) -> date | None:
    """The calendar day a stored date stands for. The site stores days as local midnight with a
    fixed offset, whatever the season: '2026-12-12T05:00:00Z' is Dec 12 and
    '2026-12-13T04:59:59Z' (an end of day) is Dec 12, so the UTC date is used, minus one for
    an end-of-day value in the early hours. Converting to Central time would land a day early
    in winter."""
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.hour < 12 and dt.minute == 59 and dt.second == 59:
        return dt.date() - timedelta(days=1)
    return dt.date()


def occurrence_days(dates_text: str | None, recurrence: str | None, first: date | None, last: date | None,
                    next_day: date | None, lo: date, hi: date) -> list[date]:
    """The days an event happens on, within [lo, hi)."""
    days: list[date] = []
    listed = [date(int(y), int(m), int(d)) for m, d, y in re.findall(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b", dates_text or "")]
    rec = (recurrence or "").lower()
    if len(listed) > 1:
        days = listed                       # a list of dates
    elif rec.startswith("recurring weekly") and first and last:
        wanted = {i for i, w in enumerate(WEEKDAYS) if w in rec}
        d = max(first, lo)
        while d <= last and d < hi and wanted:
            if d.weekday() in wanted:
                days.append(d)
            d += timedelta(days=1)
    elif rec.startswith("recurring daily") and first and last:
        d = max(first, lo)
        while d <= last and d < hi:
            days.append(d)
            d += timedelta(days=1)
    elif not rec and first:
        # One day, or a range shown as one listing; a range already under way starts today.
        days = [lo if first < lo <= (last or first) else first]
    elif next_day:
        days = [next_day]
    return sorted({d for d in days if lo <= d < hi})


class SimpleviewPagesFetcher(Fetcher):
    name = "simpleview_pages"
    min_delay_s = 2.5        # robots.txt Crawl-delay: 2

    def fetch(self) -> list[Event]:
        base = self.cfg["base_url"].rstrip("/")
        sitemap = self.get(base + "/sitemap.xml").text
        urls = [u for u in re.findall(r"<loc>([^<]+)</loc>", sitemap) if re.search(r"/event/[^/]+/\d+/?$", u)]
        events: dict[tuple, Event] = {}
        for url in urls[: self.cfg.get("max_pages", 400)]:
            try:
                page = self.get(url).text
            except Exception:       # one missing page shouldn't stop the rest
                continue
            for ev in self.parse_page(page, url):
                # The same show often has a page per run of dates; keep one per showing.
                if self.in_window(ev):
                    events.setdefault((ev.title.lower(), ev.start_at, (ev.venue_name or "").lower()), ev)
        return list(events.values())

    def parse_page(self, page: str, url: str) -> list[Event]:
        rec_id = re.search(r"/event/[^/]+/(\d+)/?$", url)
        if not rec_id:
            return []
        lines = _text_lines(page)
        title = (_meta(page, "og:title") or "").split(" | ")[0].strip()
        if not title:
            return []
        first, last = _day(_json(page, "startDate"), self.tz), _day(_json(page, "endDate"), self.tz)
        next_day = _day(_json(page, "nextDate"), self.tz)
        start, end = self.window()
        days = occurrence_days(_field(lines, "Dates"), _field(lines, "Recurrence"), first, last, next_day,
                               start.date(), end.date())
        t0, t1 = _clock(_json(page, "startTime")), _clock(_json(page, "endTime"))
        venue = _field(lines, "Location") or _json(page, "location")
        address = _field(lines, "Address") or _json(page, "address1")
        if address:
            address = re.sub(r"\s+,", ",", address)
        try:
            lat, lon = float(_json(page, "latitude") or ""), float(_json(page, "longitude") or "")
        except ValueError:
            lat = lon = None
        price = (_field(lines, "Price") or _json(page, "admission") or "").strip()
        free = bool(re.fullmatch(r"(?i)free\.?|\$?0(\.00)?", price)) or None
        image = _meta(page, "og:image")
        recurrence = (_field(lines, "Recurrence") or "").lower()
        ranged = not recurrence and first and last and last > first and len(days) == 1
        # Exhibitions and open hours come as "every day" (or 4+ days a week) for weeks: one
        # listing that runs the whole stretch, not a copy on every day.
        busy_week = recurrence.startswith("recurring weekly") and sum(w in recurrence for w in WEEKDAYS) >= 4
        if (recurrence.startswith("recurring daily") or busy_week) and first and last and (last - first).days > 14 and days:
            days, ranged = days[:1], True
        out = []
        for d in days[:MAX_PER_PAGE]:
            s = datetime.combine(d, t0 or time(0, 0), self.tz)
            if ranged:                       # one listing that runs over several days
                e = datetime.combine(last, t1 or time(23, 59), self.tz)
            elif t1:
                e = datetime.combine(d, t1, self.tz)
            else:
                e = datetime.combine(d, time(23, 59), self.tz) if not t0 else None
            out.append(Event(
                source=self.source_name,
                source_event_id=f"{rec_id.group(1)}-{d:%Y%m%d}",
                title=htmllib.unescape(title),
                start_at=s,
                end_at=e if e and e > s else None,
                venue_name=venue,
                address=address,
                lat=lat,
                lon=lon,
                is_free=free,
                price_min=0 if free else None,
                price_max=0 if free else None,
                category=self.cfg.get("category_label"),
                url=url,
                image_url=image if image and image.startswith("https://") else None,
            ))
        return out
