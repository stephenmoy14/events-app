"""Temporary: fetch Rochester's sources without the database and show what the page would get."""
import collections, json, os, sys, time
from datetime import datetime
import httpx
from events_pipeline.config import load_city
from events_pipeline.enrich import VenueRules, enrich, in_area
from events_pipeline.sources import REGISTRY

city = load_city("rochester")
venues = VenueRules(city.get("venue_categories"))
allev = []
for name, cfg in city["sources"].items():
    try:
        evs = REGISTRY[cfg.get("fetcher", name)](city, cfg, name).fetch()
    except Exception as e:
        print(f"[{name}] FAILED {e!r}"); continue
    kept = [e for e in evs if in_area(e, city)]
    print(f"[{name}] found {len(evs)}, in city {len(kept)}")
    allev += kept
allev = enrich(allev, None, venues)
days = collections.Counter(e.start_at.date() for e in allev)
print(f"TOTAL {len(allev)} events; {len(days)} days with any; per day avg {len(allev)/60:.1f}")
print("by group", collections.Counter(e.category_group for e in allev).most_common())
print("by source+group", collections.Counter((e.source, e.category_group) for e in allev).most_common(40))
print("library labels", collections.Counter(e.category for e in allev if e.source == "rochester_public_library").most_common(30))
for e in sorted(allev, key=lambda e: e.start_at)[:40]:
    print(f"  {e.start_at:%a %b %d %H:%M} [{e.category_group}] {e.title[:60]} @ {e.venue_name} ({e.source})")
print("week sample:", [(str(d), n) for d, n in sorted(days.items())[:14]])

c = httpx.Client(timeout=25, headers={"User-Agent": "EventsAppProbe/0.1 (github.com/stephenmoy14/events-app)"})
for q in ("Rochester Public Library, 101 2nd St SE, Rochester, MN", "Mayowood, Rochester, MN", "Mayowood Mansion, Rochester, MN",
          "3720 Mayowood Road SW, Rochester, MN", "Rochester Farmers Market, Rochester, MN", "Graham Park, Rochester, MN",
          "35 Fairgrounds Avenue SE, Rochester, MN"):
    time.sleep(1.2)
    r = c.get("https://nominatim.openstreetmap.org/search", params={"q": q, "format": "jsonv2", "limit": 3})
    print("NOMINATIM", q, "->", [(x["display_name"][:70], x["lat"], x["lon"]) for x in r.json()] if r.status_code == 200 else r.status_code)
