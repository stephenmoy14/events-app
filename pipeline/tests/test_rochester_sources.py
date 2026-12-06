from datetime import datetime
from zoneinfo import ZoneInfo

from events_pipeline.config import load_city
from events_pipeline.enrich import category_group
from events_pipeline.sources import REGISTRY
from events_pipeline.sources.librarymarket import LibraryMarketFetcher

CT = ZoneInfo("America/Chicago")
CITY = {"timezone": "America/Chicago", "window_days": 65}
CFG = {"library": "rochesterpubliclibrary", "venue": {"name": "Rochester Public Library", "address": "101 2nd St SE"}}

ROWS = [
    {"title": "Baby Gym", "id": "35929", "public": True, "published": True,
     "url": "https://rochesterpubliclibrary.librarymarket.com/event/baby-gym-36",
     "start_date": "2026-12-07 10:30:00", "end_date": "2026-12-07 11:30:00", "timezone": "America/Chicago",
     "branch": {"80": "Downtown Branch"}, "room": {"107": "Auditorium"}, "offsite_address": None,
     "online_address": None, "program_type": {"254": "Learning", "253": "Social Gathering"},
     "age_group": {"366": "Youth (ages 0-5)"},
     "image": "https://rochesterpubliclibrary.librarymarket.com/sites/default/files/2025-02/Baby%20Gym_0.jpg"},
    {"title": "Non-Binary and Gender Non-Conforming Support Group", "id": "36037", "public": True,
     "url": "https://rochesterpubliclibrary.librarymarket.com/event/x", "start_date": "2026-12-07 18:00:00",
     "branch": {"80": "Downtown Branch"}, "program_type": {"396": "Partner Program"}, "age_group": []},
    {"title": "Craft &amp; Chat", "id": "36623", "url": "http://rochesterpubliclibrary.librarymarket.com/event/craft-chat-143",
     "start_date": "2026-12-08 16:00:00", "end_date": "2026-12-08 19:00:00", "branch": {"80": "Downtown Branch"},
     "program_type": {"54": "Creative", "253": "Social Gathering"}, "age_group": {"91": "Adults"}, "image": None},
    {"title": "Story Walk at Quarry Hill", "id": "4", "url": "https://rochesterpubliclibrary.librarymarket.com/event/y",
     "start_date": "2026-12-12 10:00:00", "branch": [], "offsite_address": "Quarry Hill Nature Center, 701 Silver Creek Rd NE",
     "program_type": {"1": "Learning"}, "age_group": {"2": "Kids (ages 6-11)"}},
    {"title": "", "id": "5", "url": "https://x.example/e", "start_date": "2026-12-12 10:00:00"},
    {"title": "No date", "id": "6", "url": "https://x.example/e"},
]


def test_librarymarket_reads_fields_and_skips_groups():
    evs = {e.title: e for e in LibraryMarketFetcher(CITY, CFG, "rochester_public_library").parse_rows(ROWS)}
    assert set(evs) == {"Baby Gym", "Craft & Chat", "Story Walk at Quarry Hill"}
    gym = evs["Baby Gym"]
    assert gym.start_at == datetime(2026, 12, 7, 10, 30, tzinfo=CT)
    assert gym.end_at == datetime(2026, 12, 7, 11, 30, tzinfo=CT)
    assert gym.venue_name == "Rochester Public Library" and gym.address == "101 2nd St SE"
    assert gym.is_free is True and gym.source_event_id == "35929"
    assert gym.category == "Learning / Social Gathering / Kids"
    assert category_group(gym.category, gym.title) == "family"
    craft = evs["Craft & Chat"]
    assert str(craft.url).startswith("https://") and craft.image_url is None
    assert category_group(craft.category, craft.title) == "arts"
    walk = evs["Story Walk at Quarry Hill"]
    assert walk.venue_name == "Quarry Hill Nature Center" and walk.address.startswith("Quarry Hill")
    assert walk.lat is None


def test_rochester_config_loads_and_fetchers_exist():
    city = load_city("rochester")
    assert city["city"] == "rochester" and city["timezone"] == "America/Chicago"
    assert not city.get("neighborhoods")
    for name, cfg in city["sources"].items():
        assert name.startswith("rochester_")
        assert cfg.get("fetcher", name) in REGISTRY
