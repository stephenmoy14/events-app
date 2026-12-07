"""Temporary: can Experience Rochester's public event pages be read the ordinary way (sitemap + page)?"""
import re
import time

import httpx

c = httpx.Client(timeout=40, follow_redirects=True, headers={"User-Agent": "EventsAppProbe/0.1 (github.com/stephenmoy14/events-app)"})
for base in ("https://www.experiencerochestermn.com", "https://rochesterlocal.com"):
    print("##", base)
    r = c.get(base + "/robots.txt")
    print("  robots:", r.status_code, " | ".join(l.strip() for l in r.text.splitlines() if l.strip())[:400])
    maps = re.findall(r"(?im)^sitemap:\s*(\S+)", r.text) or [base + "/sitemap.xml"]
    for m in maps[:3]:
        time.sleep(2)
        r = c.get(m)
        locs = re.findall(r"<loc>([^<]+)</loc>", r.text)
        ev = [u for u in locs if re.search(r"/event/[^/]+/\d+/?$", u)]
        print(f"  {m}: HTTP {r.status_code}, {len(locs)} locs, {len(ev)} event-ish; sub-sitemaps: {[u for u in locs if u.endswith('.xml')][:6]}")
        for sub in [u for u in locs if u.endswith(".xml") and "event" in u.lower()][:2]:
            time.sleep(2)
            r2 = c.get(sub)
            sl = re.findall(r"<loc>([^<]+)</loc>", r2.text)
            print(f"   {sub}: {len(sl)} urls, e.g. {sl[:3]}")
            ev = sl
        if ev:
            time.sleep(2)
            print("   event urls:", len(ev), ev[:5])
            p = c.get(ev[-1])
            ld = re.findall(r'<script type="application/ld\+json">(.*?)</script>', p.text, re.S)
            dates = re.findall(r"(?i)(?:startDate|start_date|data-start)[^0-9]{0,12}(\d{4}-\d{2}-\d{2}[T 0-9:]*)", p.text)[:4]
            print("   dates on page:", dates, "| og:title:", re.findall(r'og:title" content="([^"]*)', p.text)[:1])
            print(f"   sample {ev[-1]}: HTTP {p.status_code}, ld+json blocks {len(ld)}; {[b[:900] for b in ld if '"Event' in b][:1]}")
            break
