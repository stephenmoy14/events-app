"""Temporary: run the three new sources without the database and show what they'd add."""
import collections
from events_pipeline.config import load_city
from events_pipeline.enrich import VenueRules, enrich, in_area
from events_pipeline.sources import REGISTRY

for city_name, names in (("chicago", ["forest_preserves_cook_county", "art_institute"]), ("ny", ["nyc_permits"])):
    city = load_city(city_name)
    venues = VenueRules(city.get("venue_categories"))
    for name in names:
        cfg = city["sources"][name]
        try:
            evs = REGISTRY[cfg.get("fetcher", name)](city, cfg, name).fetch()
        except Exception as e:
            print(f"[{name}] FAILED {e!r}"); continue
        kept = [e for e in evs if in_area(e, city)]
        kept = enrich(kept, None, venues)
        print(f"\n[{city_name}/{name}] found {len(evs)}, in area {len(kept)}")
        print("  groups:", collections.Counter(e.category_group for e in kept).most_common())
        print("  labels:", collections.Counter(e.category for e in kept).most_common(12))
        print("  free:", collections.Counter(e.is_free for e in kept).most_common())
        for e in sorted(kept, key=lambda e: e.start_at)[:25]:
            loc = e.start_at.astimezone(city_tz) if (city_tz := __import__("zoneinfo").ZoneInfo(city["timezone"])) else e.start_at
            print(f"   {loc:%a %b %d %H:%M} [{e.category_group}] {e.title[:55]} @ {(e.venue_name or '')[:45]} {'· ' + (e.neighborhood or '') if e.neighborhood else ''}")
