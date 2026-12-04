from datetime import datetime
from zoneinfo import ZoneInfo

from events_pipeline.enrich import category_group
from events_pipeline.sources.nyc_parks import NycParksFetcher
from events_pipeline.sources.ticketmaster import TicketmasterFetcher

NY = ZoneInfo("America/New_York")
CITY = {"timezone": "America/New_York", "window_days": 65}

ROWS = [
    {"title": "Total Body Fitness", "guid": "1", "starttime": "2026-12-03T08:00:00.000",
     "categories": "Fitness | Shape Up NYC | Exercise Classes", "link": {"url": "http://www.nycgovparks.org/events/x"}},
    {"title": "Winter Solstice Walk", "guid": "2", "starttime": "2026-12-20T14:00:00.000",
     "endtime": "2026-12-20T15:30:00.000", "parknames": "Inwood Hill Park, Fort Tryon Park",
     "location": "Nature Center (in Inwood Hill Park)", "categories": "Nature | Urban Park Rangers | Best for Kids",
     "coordinates": "40.87234, -73.92490", "description": "Join the Rangers on this free walk.",
     "link": {"url": "http://www.nycgovparks.org/events/2026/12/20/winter-solstice-walk"},
     "image": {"url": "http://www.nycgovparks.org/common_images/events/a.png"}},
    {"title": "Holiday Lantern Workshop", "guid": "3", "starttime": "2026-12-12T11:00:00.000",
     "categories": "Arts &amp; Crafts | Education", "description": "Materials fee $10. Free for members.",
     "link": {"url": "https://www.nycgovparks.org/events/y"}},
    {"title": "", "guid": "4", "starttime": "2026-12-12T11:00:00.000"},
]


def test_parks_skips_classes_and_reads_fields():
    evs = {e.title: e for e in NycParksFetcher(CITY, {}, source_name="nyc_parks").parse_rows(ROWS)}
    assert set(evs) == {"Winter Solstice Walk", "Holiday Lantern Workshop"}
    walk = evs["Winter Solstice Walk"]
    assert walk.start_at == datetime(2026, 12, 20, 14, 0, tzinfo=NY)
    assert walk.end_at == datetime(2026, 12, 20, 15, 30, tzinfo=NY)
    assert walk.venue_name == "Inwood Hill Park" and walk.lat == 40.87234 and walk.lon == -73.9249
    assert walk.is_free is True and walk.category == "Nature"
    assert str(walk.url).startswith("https://") and str(walk.image_url).startswith("https://")
    assert category_group(walk.category, walk.title) == "outdoors"
    craft = evs["Holiday Lantern Workshop"]
    assert craft.is_free is None                    # mentions a fee
    assert craft.category == "Arts & Crafts / Education"


def tm_event(state):
    return {"id": "x", "name": "Show", "url": "https://www.ticketmaster.com/x",
            "dates": {"start": {"dateTime": "2026-12-09T00:00:00Z"}},
            "_embedded": {"venues": [{"name": "V", "state": {"stateCode": state}}]}}


def test_ticketmaster_keeps_only_listed_states():
    tm = TicketmasterFetcher(CITY, {"keep_states": ["NY"]}, source_name="ny_ticketmaster")
    assert tm._state_ok(tm_event("NY")) and not tm._state_ok(tm_event("NJ"))
    assert TicketmasterFetcher(CITY, {}, source_name="ticketmaster")._state_ok(tm_event("NJ"))


def test_ticketmaster_skips_attraction_passes():
    from datetime import datetime, timezone
    from events_pipeline.models import Event
    cfg = {"skip_titles": [r"\bflex(ible)? (entry|admission)\b", r"\btour experience\b"], "skip_started_before_window": True}
    tm = TicketmasterFetcher(CITY, cfg, source_name="ny_ticketmaster")
    start = datetime(2026, 12, 4, 5, tzinfo=timezone.utc)
    ev = lambda title, d: Event(source="ny_ticketmaster", source_event_id=title, title=title, start_at=d, url="https://x.example/e")
    assert tm._wanted(ev("Knicks vs. Celtics", datetime(2026, 12, 9, 0, tzinfo=timezone.utc)), start)
    assert not tm._wanted(ev("Balloon Museum - Flexible Entry", datetime(2026, 12, 9, tzinfo=timezone.utc)), start)
    assert not tm._wanted(ev("Radio City Music Hall Tour Experience", datetime(2026, 12, 9, tzinfo=timezone.utc)), start)
    assert not tm._wanted(ev("Museum Pass", datetime(2026, 4, 29, tzinfo=timezone.utc)), start)


def test_neighborhood_names_kept_unless_all_capitals():
    from events_pipeline.enrich import _pretty
    assert _pretty("LINCOLN PARK") == "Lincoln Park"
    assert _pretty("Hell's Kitchen") == "Hell's Kitchen"


def test_broad_arts_label_defers_to_title_then_venue():
    from events_pipeline.enrich import VenueRules, classify
    venues = VenueRules({"comedy": ["Union Hall"], "music": ["Elsewhere"]})
    assert classify("Performing & Visual Arts", "Friday Night Comedy", "UES Club", venues)[0] == "comedy"
    assert classify("Performing & Visual Arts", "Whiplash", "Union Hall", venues)[0] == "comedy"
    assert classify("Performing & Visual Arts", "Holiday Print Fair", "Brooklyn Museum", venues)[0] == "arts"
    assert classify("Museums", "Whiplash", "Union Hall", venues)[0] == "arts"


def test_ticketmaster_collapses_timed_entry_slots_but_not_two_shows():
    from datetime import datetime, timezone
    from events_pipeline.models import Event
    tm = TicketmasterFetcher(CITY, {"collapse_timed_entry": True}, source_name="ny_ticketmaster")
    def ev(i, title, hour, minute=0):
        return Event(source="ny_ticketmaster", source_event_id=f"{title}{i}", title=title, venue_name="V",
                     start_at=datetime(2026, 12, 5, hour, minute, tzinfo=timezone.utc), url="https://x.example/e")
    slots = [ev(i, "Balloon Museum", 15, 15 * i % 60) for i in range(4)] + [ev(9, "Balloon Museum", 21)]
    shows = [ev(1, "Hamilton", 19), ev(2, "Hamilton", 23, 30)]
    out = tm.collapse_timed_entry(slots + shows)
    balloon = [e for e in out if e.title == "Balloon Museum"]
    assert len(balloon) == 1 and balloon[0].start_at.hour == 15 and balloon[0].end_at.hour == 21
    assert len([e for e in out if e.title == "Hamilton"]) == 2
