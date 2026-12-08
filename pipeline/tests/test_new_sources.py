import json
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from events_pipeline.enrich import category_group
from events_pipeline.sources.localist import LocalistFetcher, _cost
from events_pipeline.sources.park_district import ParkDistrictFetcher

FIX = Path(__file__).parent / "fixtures"
CITY = {"timezone": "America/Chicago", "window_days": 65}
CHI = ZoneInfo("America/Chicago")


def park():
    return ParkDistrictFetcher(CITY, {}, source_name="chicago_park_district")


def test_park_keeps_events_and_skips_classes_restricted_cancelled():
    evs = {e.title: e for e in park().parse_rows(json.loads((FIX / "park_district_sample.json").read_text()))}
    assert set(evs) == {"Holiday Flower Show W at Garfield Conservatory", "Jazz City at Hamilton",
                        "Dance - Nutcracker Storybook Adventure at Morgan Park SC"}


def test_park_fields_and_categories():
    evs = {e.title: e for e in park().parse_rows(json.loads((FIX / "park_district_sample.json").read_text()))}
    jazz = evs["Jazz City at Hamilton"]
    assert jazz.start_at == datetime(2026, 12, 4, 18, 30, tzinfo=CHI)
    assert jazz.venue_name == "Hamilton (Alexander) Park" and jazz.is_free is True
    assert jazz.category == "Music"                       # "Night Out in the Parks" dropped
    assert category_group(jazz.category, jazz.title) == "music"
    assert str(jazz.url).endswith("jazz-city-hamilton-0")
    show = evs["Holiday Flower Show W at Garfield Conservatory"]
    assert show.end_at == datetime(2027, 1, 6, 20, 0, tzinfo=CHI)    # long-running, still listed
    assert category_group(show.category, show.title) in ("community", "outdoors")
    dance = evs["Dance - Nutcracker Storybook Adventure at Morgan Park SC"]
    assert dance.price_min == 15 and dance.is_free is False
    assert dance.lat is None


def localist(**cfg):
    return LocalistFetcher(CITY, {"base_url": "https://events.depaul.edu", "venue_prefix": "DePaul", **cfg},
                           source_name="depaul")


def test_localist_public_events_only_one_row_per_date():
    evs = localist().parse_page(json.loads((FIX / "localist_depaul_sample.json").read_text()))
    titles = sorted({e.title for e in evs})
    assert titles == ["The Winter's Tale", "Winter Choral Concert"]
    concert = [e for e in evs if e.title == "Winter Choral Concert"]
    assert len(concert) == 2 and len({e.source_event_id for e in concert}) == 2
    c = concert[0]
    assert c.venue_name == "DePaul – Holtschneider Performance Center"
    assert c.is_free is True and c.category == "Performances / School of Music"
    assert category_group(c.category, c.title) == "music"


def test_localist_price_text():
    play = [e for e in localist().parse_page(json.loads((FIX / "localist_depaul_sample.json").read_text()))
            if e.title == "The Winter's Tale"][0]
    assert play.price_min == 10 and play.is_free is None
    assert category_group(play.category, play.title) == "theater"
    assert _cost("Free with RSVP") == 0 and _cost(None) is None


def test_park_specific_label_beats_holiday():
    rows = [{"activity_id": "1", "type": "Event", "title": "City-Wide Symphony Orchestra Holiday Concert",
             "start_date": "2026-12-12T19:00:00.000", "category": "Music, Night Out in the Parks, Winter Holidays"},
            {"activity_id": "2", "type": "Event", "title": "Holiday Skate with Santa",
             "start_date": "2026-12-12T13:00:00.000", "category": "Holidays, Ice Skating"}]
    a, b = park().parse_rows(rows)
    assert a.category == "Winter Holidays / Music" and category_group(a.category, a.title) == "music"
    assert category_group(b.category, b.title) == "community"


from events_pipeline.sources.tribe_events import TribeEventsFetcher  # noqa: E402


def tribe(name, **cfg):
    return TribeEventsFetcher({**CITY, "state_code": "IL"}, {"base_url": "https://x.org", **cfg}, source_name=name)


def raw(title, venue=None, cats=(), cost=""):
    return {"title": title, "url": f"https://x.org/e/{title}", "utc_start_date": "2026-12-05 16:00:00",
            "venue": venue or [], "categories": [{"name": c} for c in cats], "cost": cost}


def test_tribe_default_venue_skip_categories_and_online():
    f = tribe("chicago_history_museum", skip_categories=["Member Event"],
              default_venue={"name": "Chicago History Museum", "address": "1601 N. Clark St.", "lat": 41.91, "lon": -87.63})
    ev = f.parse(raw("America 250 Screening", cats=["Film Screening", "Free Event"], cost="Free, registration required"))
    assert ev.venue_name == "Chicago History Museum" and ev.lat == 41.91 and ev.is_free is True
    assert f.parse(raw("Members’ Holiday Party", cats=["Member Event"])) is None
    assert f.parse(raw("American Prophets (ONLINE)", venue={"venue": "Virtual", "city": "Chicago"})) is None
    assert f.parse(raw("Talk", venue={"venue": "Virtual"})) is None


def test_choose_chicago_keeps_its_old_behavior_for_online():
    assert tribe("choose_chicago").parse(raw("Webinar", venue={"venue": "Virtual"})) is not None


def test_tribe_skip_titles():
    f = tribe("lincoln_park_zoo", skip_titles=["^fall fest$"])
    assert f.parse(raw("Fall Fest")) is None and f.parse(raw("Fall Festival of Lights")) is not None


def test_classics_file_loads_and_is_complete():
    from events_pipeline.classics import load
    rows = load(Path(__file__).resolve().parents[2])
    assert len(rows) >= 100
    assert len({r["slug"] for r in rows}) == len(rows)
    for r in rows:
        assert r["type"] in {"eat", "drink", "music", "see", "architecture", "outdoors", "neighborhood", "experience"}, r["slug"]
        assert r["ages"] in ("all", "21+") and r["lat"] and r["lon"] and r["why"], r["slug"]
        assert all(1 <= m <= 12 for m in r["months"] or []), r["slug"]


def test_places_parse_skips_chains_closed_and_unnamed():
    from events_pipeline.places import parse
    els = [
        {"type": "node", "id": 1, "lat": 41.9, "lon": -87.6, "tags": {"amenity": "restaurant", "name": "Lou Mitchell's", "cuisine": "american;breakfast", "addr:housenumber": "565", "addr:street": "West Jackson Boulevard"}},
        {"type": "way", "id": 2, "center": {"lat": 41.8, "lon": -87.7}, "tags": {"amenity": "fast_food", "name": "Jim's Original", "cuisine": "hot_dog"}},
        {"type": "node", "id": 3, "lat": 41.9, "lon": -87.6, "tags": {"amenity": "fast_food", "name": "McDonald's", "brand": "McDonald's"}},
        {"type": "node", "id": 4, "lat": 41.9, "lon": -87.6, "tags": {"amenity": "bar", "name": "Gone Bar", "disused:amenity": "bar"}},
        {"type": "node", "id": 5, "lat": 41.9, "lon": -87.6, "tags": {"amenity": "cafe"}},
    ]
    rows = parse(els)
    assert [r["name"] for r in rows] == ["Lou Mitchell's", "Jim's Original"]
    assert rows[0]["cuisine"] == "American, Breakfast" and rows[0]["address"] == "565 West Jackson Boulevard"
    assert rows[1]["osm_id"] == "way/2" and rows[1]["lat"] == 41.8


def test_places_parse_keeps_opening_hours():
    from events_pipeline.places import parse
    rows = parse([{"type": "node", "id": 9, "lat": 41.9, "lon": -87.6,
                   "tags": {"amenity": "cafe", "name": "Morning Cup", "opening_hours": " Mo-Fr 07:00-15:00; Sa,Su 08:00-14:00 "}}])
    assert rows[0]["opening_hours"] == "Mo-Fr 07:00-15:00; Sa,Su 08:00-14:00"
