from datetime import datetime
from zoneinfo import ZoneInfo

from events_pipeline.config import load_city
from events_pipeline.sources import REGISTRY
from events_pipeline.sources.artic import ArticFetcher
from events_pipeline.sources.nyc_permits import NycPermitsFetcher, tidy_place

CT, ET = ZoneInfo("America/Chicago"), ZoneInfo("America/New_York")


def test_artic_times_price_and_private():
    rows = [
        {"id": 1, "title": "Spotlight Talk: Gabriel Metsu", "start_date": "2026-12-07T00:00:00-06:00",
         "end_date": "2026-12-07T00:00:00-06:00", "start_time": "13:00", "end_time": "13:30",
         "location": "Meet in Gallery 213", "is_free": True, "is_admission_required": True,
         "web_url": "https://www.artic.edu/events/1/spotlight-talk", "image_url": None, "program_titles": []},
        {"id": 2, "title": "Holiday Art Making", "start_date": "2026-12-26T00:00:00-06:00",
         "start_time": "10:30:00", "end_time": None, "is_free": True, "is_admission_required": False,
         "web_url": None, "program_titles": ["Families"]},
        {"id": 3, "title": "Members' Preview", "start_date": "2026-12-08T00:00:00-06:00", "is_private": True},
        {"id": 4, "title": "Drop-In Sketching", "start_date": "2027-01-07T00:00:00-06:00"},
        {"id": 5, "title": "Member Lecture: Mary Cassatt", "start_date": "2026-12-18T00:00:00-06:00", "start_time": "11:00"},
    ]
    evs = {e.title: e for e in ArticFetcher({"timezone": "America/Chicago"}, {}, "art_institute").parse_rows(rows)}
    assert set(evs) == {"Spotlight Talk: Gabriel Metsu", "Holiday Art Making", "Drop-In Sketching"}
    talk = evs["Spotlight Talk: Gabriel Metsu"]
    assert talk.start_at == datetime(2026, 12, 7, 13, 0, tzinfo=CT)
    assert talk.end_at == datetime(2026, 12, 7, 13, 30, tzinfo=CT)
    assert talk.is_free is None                 # free, but admission is required
    assert "Talk" in talk.category and talk.venue_name == "Art Institute of Chicago"
    art = evs["Holiday Art Making"]
    assert art.is_free is True and art.end_at is None and str(art.url).endswith("/events/2")
    sketch = evs["Drop-In Sketching"]
    assert sketch.start_at.hour == 0 and sketch.end_at.hour == 23     # no time: all day


def test_nyc_permits_keeps_public_events_and_tidies_places():
    rows = [
        {"event_id": "1", "event_name": "Columbia Thursday Sunday Greenmarket", "start_date_time": "2026-12-10T06:00:00.000",
         "end_date_time": "2026-12-10T17:00:00.000", "event_type": "Farmers Market", "event_borough": "Manhattan",
         "event_location": "BROADWAY between WEST  113 STREET and WEST  116 STREET"},
        {"event_id": "2", "event_name": "HOLIDAY STREET FAIR", "start_date_time": "2026-12-12T10:00:00.000",
         "end_date_time": "2026-12-12T18:00:00.000", "event_type": "Street Event", "event_borough": "Brooklyn",
         "event_location": "5 AVENUE between 9 STREET and 14 STREET"},
        {"event_id": "3", "event_name": "Holiday Market Setup", "start_date_time": "2026-12-11T06:00:00.000",
         "event_type": "Plaza Event", "event_borough": "Manhattan", "event_location": "Union Square"},
        {"event_id": "4", "event_name": "", "start_date_time": "2026-12-11T06:00:00.000", "event_type": "Parade"},
        {"event_id": "5", "event_name": "Pinterest Event at Studio 525", "start_date_time": "2026-12-10T11:00:00.000",
         "event_type": "Street Event", "event_location": "WEST 24 STREET between 10 AVENUE and 11 AVENUE"},
        {"event_id": "6", "event_name": "Street Health Outreach and Wellness", "start_date_time": "2026-12-10T07:30:00.000",
         "event_type": "Street Event", "event_location": "HART STREET"},
        {"event_id": "7", "event_name": "Astor Place Hanukkah Celebration Menorah Lighting", "start_date_time": "2026-12-10T16:45:00.000",
         "event_type": "Plaza Event", "event_location": "Astor Place Plaza"},
    ]
    evs = {e.title: e for e in NycPermitsFetcher({"timezone": "America/New_York"}, {}, "nyc_permits").parse_rows(rows)}
    assert set(evs) == {"Columbia Thursday Sunday Greenmarket", "Holiday Street Fair",
                        "Astor Place Hanukkah Celebration Menorah Lighting"}
    gm = evs["Columbia Thursday Sunday Greenmarket"]
    assert gm.start_at == datetime(2026, 12, 10, 6, 0, tzinfo=ET)
    assert gm.venue_name == "Broadway between West 113 Street and West 116 Street"
    assert gm.address.endswith("Manhattan, NY") and gm.is_free is True and gm.category == "Farmers Market"
    assert evs["Holiday Street Fair"].category == "Street Fair"
    assert tidy_place("UNION SQUARE ") == "Union Square"


def test_new_sources_are_configured():
    chicago, ny = load_city("chicago"), load_city("ny")
    for city, names in ((chicago, ["forest_preserves_cook_county", "art_institute"]), (ny, ["nyc_permits"])):
        for n in names:
            cfg = city["sources"][n]
            assert cfg["enabled"] and cfg.get("fetcher", n) in REGISTRY


def test_forest_preserves_labels():
    from events_pipeline.enrich import category_group
    assert category_group("Cross-Country Skiing / Central Cook County", "Ski Seminar") == "sports"
    assert category_group("Animal Ambassador / North Cook County", "Wildlife Connections") == "outdoors"
    assert category_group("Hiking & Walking", "Evening Owl Prowl") == "outdoors"
