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
        ev = [u for u in locs if "/event" in u]
        print(f"  {m}: HTTP {r.status_code}, {len(locs)} locs, {len(ev)} event-ish; sub-sitemaps: {[u for u in locs if u.endswith('.xml')][:6]}")
        for sub in [u for u in locs if u.endswith(".xml") and "event" in u.lower()][:2]:
            time.sleep(2)
            r2 = c.get(sub)
            sl = re.findall(r"<loc>([^<]+)</loc>", r2.text)
            print(f"   {sub}: {len(sl)} urls, e.g. {sl[:3]}")
            ev = sl
        if ev:
            time.sleep(2)
            p = c.get(ev[-1])
            ld = re.findall(r'<script type="application/ld\+json">(.*?)</script>', p.text, re.S)
            print(f"   sample {ev[-1]}: HTTP {p.status_code}, ld+json blocks {len(ld)}; {[b[:300] for b in ld if 'Event' in b][:1]}")
            break
