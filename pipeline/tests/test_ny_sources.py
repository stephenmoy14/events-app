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
