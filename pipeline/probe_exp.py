"""Temporary: what does an Experience Rochester event page hold? Print the useful bits of 3 pages."""
import re
import time

import httpx

c = httpx.Client(timeout=40, follow_redirects=True, headers={"User-Agent": "EventsAppProbe/0.1 (github.com/stephenmoy14/events-app)"})
base = "https://www.experiencerochestermn.com"
sm = c.get(base + "/sitemap.xml").text
urls = [u for u in re.findall(r"<loc>([^<]+)</loc>", sm) if re.search(r"/event/[^/]+/\d+/?$", u)]
lastmods = re.findall(r"<url>\s*<loc>([^<]+/event/[^<]+)</loc>\s*(?:<lastmod>([^<]*)</lastmod>)?", sm)
print("event urls:", len(urls), "| with lastmod sample:", lastmods[:2])
for u in (urls[0], urls[len(urls) // 2], urls[-1]):
    time.sleep(2.5)
    p = c.get(u)
    h = p.text
    print("\n=====", u, p.status_code, len(h))
    for pat in (r'<meta property="og:[^>]+>', r'<meta name="description"[^>]+>',
                r'"(?:startDate|endDate|nextDate|recurrence|recurType|times|startTime|endTime|admission|price|address1|city|latitude|longitude|location|hostname)"\s*:\s*("[^"]{0,120}"|[-0-9.]+|true|false|\[[^\]]{0,200}\]|\{[^}]{0,200}\})'):
        for m in re.findall(pat, h)[:14]:
            print("  ", m[:220])
    body = re.sub(r"<script.*?</script>|<style.*?</style>", " ", h, flags=re.S)
    txt = re.sub(r"<[^>]+>", "\n", body)
    lines = [l.strip() for l in txt.splitlines() if l.strip()]
    for i, l in enumerate(lines):
        if re.search(r"(?i)^(dates?|times?|recurrence|admission|address|location|venue|starts|ends|recurring)", l) or re.search(r"\b(AM|PM|am|pm)\b", l):
            print("   txt:", " | ".join(lines[i:i + 3])[:200])
    for name, b in re.findall(r"var\s+(\w+)\s*=\s*(\{.{0,600})", h, re.S)[:4]:
        print("   var", name, ":", b[:400].replace("\n", " "))
