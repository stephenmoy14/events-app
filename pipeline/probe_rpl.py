"""Temporary: what does Rochester Public Library's LibraryMarket JSON feed look like?"""
import json, collections
import httpx
c = httpx.Client(timeout=60, follow_redirects=True, headers={"User-Agent": "EventsAppProbe/0.1 (github.com/stephenmoy14/events-app)"})
base = "https://rochesterpubliclibrary.librarymarket.com"
r = c.get(base + "/events/feed/json")
print("status", r.status_code, r.headers.get("content-type"), len(r.content))
j = r.json()
print("top type", type(j).__name__, (list(j.keys())[:20] if isinstance(j, dict) else len(j)))
items = j if isinstance(j, list) else next((v for v in j.values() if isinstance(v, list)), [])
print("items", len(items))
for it in items[:3]:
    print(json.dumps(it, indent=1)[:2500])
    print("-----")
keys = collections.Counter(k for it in items for k in (it.keys() if isinstance(it, dict) else []))
print("keys", keys.most_common(60))
for k in ("start_date", "startdate", "date", "start", "field_date"):
    vals = [it.get(k) for it in items if isinstance(it, dict) and it.get(k)]
    if vals: print(k, "min", min(map(str, vals)), "max", max(map(str, vals)))
for path in ("/events/feed/json?page=1", "/events/feed/json?start=2027-01-01", "/events/feed/ical"):
    r = c.get(base + path)
    print(path, r.status_code, len(r.content), r.text[:300].replace("\n", " | ") if "ical" in path else "")
