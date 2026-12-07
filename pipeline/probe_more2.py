"""Temporary, round 2: count what the promising public feeds hold for the next 60 days."""
import collections
import re
from datetime import date, timedelta

import httpx

c = httpx.Client(timeout=40, follow_redirects=True, headers={"User-Agent": "EventsAppProbe/0.1 (github.com/stephenmoy14/events-app)"})
T0, T1 = date.today(), date.today() + timedelta(days=60)
s, e = T0.isoformat(), T1.isoformat()


def step(name, fn):
    print(f"## {name}")
    try:
        fn()
    except Exception as ex:
        print("  failed:", repr(ex)[:200])


def artic():
    r = c.get("https://api.artic.edu/api/v1/events/search", params={
        "query[range][start_date][gte]": s, "query[range][start_date][lte]": e, "limit": 100,
        "fields": "id,title,start_date,location,is_free,is_ticketed,web_url"})
    j = r.json()
    print("  in window:", j.get("pagination", {}).get("total"))
    for x in j.get("data", [])[:10]:
        print("   ", (x.get("start_date") or "")[:16], (x.get("title") or "")[:60], "|", x.get("location"), "| free", x.get("is_free"))


def fpdcc():
    r = c.get("https://fpdcc.com/wp-json/tribe/events/v1/events", params={"per_page": 50, "start_date": s, "end_date": e})
    j = r.json()
    print("  total:", j.get("total"))
    cats = collections.Counter(cat["name"] for ev in j.get("events", []) for cat in ev.get("categories", []))
    print("  categories (first 50):", cats.most_common(10))
    for ev in j.get("events", [])[:8]:
        print("   ", ev["start_date"][:16], ev["title"][:60], "|", (ev.get("venue") or {}).get("venue"))


def livewhale(host):
    for path in ("/live/json/events/max/100", "/live/json/v2/events/max/100"):
        r = c.get(f"https://{host}{path}")
        print(f"  {path}: HTTP {r.status_code} {len(r.content)}B {r.headers.get('content-type', '')[:30]}")
        if r.status_code == 200 and "json" in r.headers.get("content-type", ""):
            j = r.json()
            items = j.get("data", j) if isinstance(j, dict) else j
            print("   items:", len(items), "keys:", list(items[0].keys())[:25] if items else None)
            for x in items[:8]:
                print("   ", str(x.get("date_iso") or x.get("date"))[:16], (x.get("title") or "")[:60], "|", x.get("location_title") or x.get("location"))
            break


def nyc_permits():
    r = c.get("https://data.cityofnewyork.us/resource/tvpp-9vvx.json", params={
        "$select": "event_type,count(*) as n", "$group": "event_type", "$where": f"start_date_time >= '{s}'", "$order": "n DESC"})
    print("  by type:", [(x["event_type"], x["n"]) for x in r.json()])
    r = c.get("https://data.cityofnewyork.us/resource/tvpp-9vvx.json", params={
        "$where": f"start_date_time >= '{s}' AND event_type in('Street Festival','Street Event','Special Event','Farmers Market','Plaza Event','Parade')",
        "$limit": 15})
    for x in r.json():
        print("   ", x["start_date_time"][:16], x["event_type"], "|", x["event_name"][:60], "|", x.get("event_location", "")[:50])
    r = c.get("https://data.cityofnewyork.us/resource/tvpp-9vvx.json", params={"$select": "max(start_date_time) as last"})
    print("  latest start in dataset:", r.json())


def find_ical_links(url):
    r = c.get(url)
    links = sorted(set(re.findall(r'href="([^"]*(?:ical|\.ics|webcal)[^"]*)"', r.text, re.I)))
    print(f"  HTTP {r.status_code}; {len(links)} calendar links:", links[:8])


step("Art Institute API", artic)
step("Forest Preserves of Cook County", fpdcc)
step("UChicago LiveWhale", lambda: livewhale("events.uchicago.edu"))
step("NYU LiveWhale", lambda: livewhale("events.nyu.edu"))
step("NYC permitted events", nyc_permits)
for name, url in [
    ("DCASE calendar", "https://www.chicago.gov/city/en/depts/dca/supp_info/events.html"),
    ("Chicago Botanic Garden", "https://www.chicagobotanic.org/calendar"),
    ("Oak Park library", "https://www.oppl.org/events/"),
    ("Evanston library", "https://www.epl.org/events/"),
    ("BRIC", "https://bricartsmedia.org/events/"),
    ("Hudson River Park", "https://hudsonriverpark.org/events/"),
    ("Experience Rochester", "https://www.experiencerochestermn.com/events/"),
    ("Mayo Civic Center", "https://www.mayociviccenter.com/events"),
    ("Downtown Rochester", "https://www.downtownrochestermn.com/events"),
    ("History Center of Olmsted County", "https://www.olmstedhistory.com/events"),
]:
    step(f"{name}: calendar links", lambda url=url: find_ical_links(url))
