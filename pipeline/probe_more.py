"""Temporary: which more event sources have a usable public feed? Status, size, counts, robots."""
import json, re, urllib.parse
from datetime import date, timedelta
import httpx

c = httpx.Client(timeout=30, follow_redirects=True, headers={"User-Agent": "EventsAppProbe/0.1 (github.com/stephenmoy14/events-app)"})
T0, T1 = date.today(), date.today() + timedelta(days=60)
robots_cache = {}

def robots(url):
    host = urllib.parse.urlsplit(url).netloc
    if host not in robots_cache:
        try:
            r = c.get(f"https://{host}/robots.txt")
            lines = [l.strip() for l in r.text.splitlines() if r.status_code == 200 and re.match(r"(?i)(user-agent|disallow|crawl-delay)", l.strip())]
            robots_cache[host] = " | ".join(lines)[:300]
        except Exception as e:
            robots_cache[host] = repr(e)[:80]
    return robots_cache[host]

def show(label, url, kind="raw"):
    try:
        r = c.get(url)
        body = r.text
        note = ""
        if kind == "tribe" and r.status_code == 200:
            try: j = r.json(); note = f"tribe total={j.get('total')} pages={j.get('total_pages')} first={[e.get('title') for e in j.get('events', [])[:3]]}"
            except ValueError: note = "not json"
        elif kind == "localist" and r.status_code == 200:
            try:
                j = r.json(); evs = j.get("events", [])
                note = f"localist page={j.get('page')} first={[e['event']['title'] for e in evs[:4]]}"
            except Exception as e: note = f"not localist json {e!r}"[:100]
        elif kind == "livewhale" and r.status_code == 200:
            try: j = r.json(); items = j.get("data", j) if isinstance(j, dict) else j; note = f"livewhale items={len(items)} first={[x.get('title') for x in items[:3]]}"
            except Exception as e: note = f"not json {e!r}"[:80]
        elif kind == "socrata" and r.status_code == 200:
            j = r.json(); note = f"rows={len(j)} sample={json.dumps(j[:2])[:600]}"
        elif kind == "ical":
            note = f"VEVENTs={body.count('BEGIN:VEVENT')}"
        else:
            note = f"title={re.search(r'<title>(.*?)</title>', body, re.S).group(1).strip()[:60] if '<title>' in body else ''}; events-ish={len(re.findall(r'(?i)event', body))}; ical-links={len(re.findall(r'(?i)ical|\.ics', body))}; tribe={'tribe-events' in body}; localist={'localist' in body.lower()}; livewhale={'livewhale' in body.lower()}"
        print(f"- {label}: HTTP {r.status_code} {len(r.content)}B · {note}")
    except Exception as e:
        print(f"- {label}: {type(e).__name__} {str(e)[:80]}")
    print(f"    robots: {robots(url)}")

s, e = T0.isoformat(), T1.isoformat()
print("## Chicago")
show("UChicago Localist", f"https://events.uchicago.edu/api/2/events?days=60&pp=5", "localist")
show("UChicago page", "https://events.uchicago.edu/")
show("UIC Localist", "https://calendar.uic.edu/api/2/events?days=60&pp=5", "localist")
show("UIC events page", "https://events.uic.edu/")
show("Columbia College Chicago", "https://www.colum.edu/events")
show("Forest Preserves Cook County tribe", f"https://fpdcc.com/wp-json/tribe/events/v1/events?per_page=5&start_date={s}&end_date={e}", "tribe")
show("Chicago Botanic Garden", "https://www.chicagobotanic.org/calendar")
show("Morton Arboretum tribe", f"https://mortonarb.org/wp-json/tribe/events/v1/events?per_page=5&start_date={s}&end_date={e}", "tribe")
show("Evanston Public Library", "https://www.epl.org/events/")
show("Oak Park Library", "https://www.oppl.org/events/")
show("Old Town School of Folk Music", "https://www.oldtownschool.org/concerts/")
show("Chicago Symphony", "https://cso.org/performances/calendar/")
show("Museum of Science and Industry", "https://www.msichicago.org/explore/whats-here/events/")
show("Field Museum", "https://www.fieldmuseum.org/our-events")
show("MCA Chicago", "https://mcachicago.org/calendar")
show("Art Institute", "https://www.artic.edu/events")
show("Art Institute API", "https://api.artic.edu/api/v1/events?limit=5", "raw")
show("Chicago Public Media/WBEZ", "https://www.chicago.gov/city/en/depts/dca/supp_info/events.html")
show("Millennium Park (city)", "https://www.chicago.gov/city/en/depts/dca/supp_info/millennium_park_events.html")
show("Chicago data portal special events", "https://data.cityofchicago.org/resource/r5kz-chrr.json?$limit=2", "socrata")

print("## New York")
show("NYC permitted events (tvpp-9vvx)", f"https://data.cityofnewyork.us/resource/tvpp-9vvx.json?$limit=3&$where=start_date_time>'{s}'", "socrata")
show("NYC permitted events count", f"https://data.cityofnewyork.us/resource/tvpp-9vvx.json?$select=event_type,count(*)&$group=event_type&$where=start_date_time>'{s}'", "socrata")
show("NYPL events", "https://www.nypl.org/events/calendar")
show("Columbia Localist", "https://events.columbia.edu/api/2/events?days=60&pp=5", "localist")
show("Columbia LiveWhale", "https://events.columbia.edu/live/json/events/max/5", "livewhale")
show("NYU Localist", "https://events.nyu.edu/api/2/events?days=60&pp=5", "localist")
show("NYU page", "https://events.nyu.edu/")
show("CUNY Graduate Center", "https://www.gc.cuny.edu/events")
show("Brooklyn Museum", "https://www.brooklynmuseum.org/calendar")
show("Lincoln Center", "https://www.lincolncenter.org/calendar")
show("BAM", "https://www.bam.org/calendar")
show("Smithsonian NMAI NY", "https://americanindian.si.edu/visit/newyork")
show("Brooklyn Bridge Park tribe", f"https://www.brooklynbridgepark.org/wp-json/tribe/events/v1/events?per_page=5&start_date={s}", "tribe")
show("Central Park Conservancy", "https://www.centralparknyc.org/events")
show("Hudson River Park", "https://hudsonriverpark.org/events/")
show("Bryant Park", "https://bryantpark.org/calendar")
show("Snug Harbor tribe", f"https://snug-harbor.org/wp-json/tribe/events/v1/events?per_page=5&start_date={s}", "tribe")
show("Wave Hill tribe", f"https://www.wavehill.org/wp-json/tribe/events/v1/events?per_page=5&start_date={s}", "tribe")
show("BRIC", "https://bricartsmedia.org/events/")
show("92NY", "https://www.92ny.org/whats-on")

print("## Rochester")
show("City of Rochester events page", "https://www.rochestermn.gov/events")
show("Rochester Public Music events", "https://www.rochestermn.gov/departments/rochester-public-music/events")
show("City iCal guess", "https://www.rochestermn.gov/Home/Components/Calendar/Event/ICal", "ical")
show("Mayo Civic Center events", "https://www.mayociviccenter.com/events")
show("Mayo Civic Center tribe", f"https://www.mayociviccenter.com/wp-json/tribe/events/v1/events?per_page=5&start_date={s}", "tribe")
show("Rochester Civic Theatre", "https://www.rochestercivictheatre.org/")
show("Rochester Civic Theatre tribe", f"https://www.rochestercivictheatre.org/wp-json/tribe/events/v1/events?per_page=5&start_date={s}", "tribe")
show("Chateau", "https://www.chateaurochester.com/")
show("Rochester Art Center tribe", f"https://www.rochesterartcenter.org/wp-json/tribe/events/v1/events?per_page=5&start_date={s}", "tribe")
show("History Center tribe", f"https://www.olmstedhistory.com/wp-json/tribe/events/v1/events?per_page=5&start_date={s}", "tribe")
show("History Center page", "https://www.olmstedhistory.com/events")
show("Downtown Rochester tribe", f"https://www.downtownrochestermn.com/wp-json/tribe/events/v1/events?per_page=5&start_date={s}", "tribe")
show("Downtown Rochester page", "https://www.downtownrochestermn.com/events")
show("DMC tribe", f"https://dmc.mn/wp-json/tribe/events/v1/events?per_page=5&start_date={s}", "tribe")
show("RCTC", "https://www.rctc.edu/events/")
show("Experience Rochester", "https://www.experiencerochestermn.com/events/")
show("Rochester Repertory Theatre", "https://www.rochesterrep.org/")
show("Rochester Symphony", "https://www.rochestersymphony.org/")
show("Olmsted County", "https://www.olmstedcounty.gov/calendar")
show("Med City FC / Rochester Ice Hawks", "https://www.rochestericehawks.com/schedule")
