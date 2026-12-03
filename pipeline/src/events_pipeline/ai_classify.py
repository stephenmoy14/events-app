"""Free AI guess for events still in "Other", run nightly after the scrape.

No paid API: a small open text-embedding model (BAAI/bge-small-en-v1.5, ~130 MB, via
fastembed/ONNX) runs right on the GitHub Actions runner. Each event's title, venue and source
label are compared with a few example phrases per category; the closest category wins only
when it is clearly closer than the runner-up. Otherwise the event stays in "Other".

Only touches upcoming events whose category came from nothing ('none') — never a source
label, venue rule, venue history or your overrides.

    python -m events_pipeline.ai_classify            # guess and save
    python -m events_pipeline.ai_classify --dry-run  # print guesses, save nothing

Needs the optional extra:  pip install -e ".[ai]"
"""
from __future__ import annotations

import argparse
import os
import sys

MODEL = "BAAI/bge-small-en-v1.5"
MIN_SCORE = float(os.environ.get("AI_MIN_SCORE", "0.62"))   # closeness to the best category
MIN_MARGIN = float(os.environ.get("AI_MIN_MARGIN", "0.05"))  # lead over the runner-up
BATCH_LIMIT = 800

# A few short phrases per category. Edit freely; more varied examples help more than many.
EXAMPLES: dict[str, list[str]] = {
    "music": ["live music concert", "band performing live", "DJ set", "jazz night", "symphony orchestra",
              "singer songwriter show", "album release party", "choir performance", "open mic for musicians"],
    "comedy": ["stand-up comedy show", "improv comedy", "comedians perform", "sketch comedy revue",
               "comedy open mic"],
    "theater": ["theatre play", "musical on stage", "opera performance", "ballet and dance performance",
                "drag show", "cabaret", "magic show", "a staged reading"],
    "arts": ["art exhibition opening", "museum exhibit", "gallery show", "film screening", "poetry reading",
             "author book signing", "photography exhibit", "craft and art making"],
    "food": ["food tasting", "wine tasting", "beer festival", "cooking class", "dinner pop-up",
             "brunch", "chef dinner", "cocktail tasting"],
    "nightlife": ["dance party at a club", "bar crawl", "trivia night at a bar", "karaoke night",
                  "watch party at a bar", "silent disco", "nightclub event"],
    "sports": ["basketball game", "hockey game", "baseball game", "soccer match", "football game",
               "run or 5K race", "yoga class", "fitness workout class", "wrestling match"],
    "outdoors": ["walking tour", "guided city tour", "nature hike", "boat tour", "bike ride",
                 "park festival lights", "garden tour", "architecture tour"],
    "family": ["kids activity", "family friendly event", "story time for children", "teen program",
               "children's show", "holiday event for families", "puppet show",
               "toddler and baby activity", "kids dance and movement class"],
    "learning": ["workshop", "lecture and talk", "class for adults", "panel discussion", "book club",
                 "career fair", "language class", "technology class", "seminar"],
    "community": ["street festival", "farmers market", "holiday market", "community meeting",
                  "volunteer event", "fundraiser gala", "parade", "cultural celebration", "craft fair"],
}

SELECT_SQL = f"""
select id::text, title, coalesce(venue_name, ''), coalesce(category, '')
from events e
where category_group = 'other' and coalesce(category_source, 'none') = 'none'
  and coalesce(e.end_at, e.start_at) > now() and duplicate_of is null and missed_runs < 2
order by start_at
limit {BATCH_LIMIT}
"""


def event_text(title: str, venue: str, label: str) -> str:
    parts = [title]
    if venue:
        parts.append(f"at {venue}")
    if label and label.lower() not in ("undefined", "miscellaneous", "other"):
        parts.append(f"({label})")
    return " ".join(parts)


class Classifier:
    def __init__(self):
        from fastembed import TextEmbedding  # optional dependency

        self.model = TextEmbedding(MODEL)
        self.groups: list[str] = []
        self.vectors = []
        for group, phrases in EXAMPLES.items():
            for vec in self.model.embed(phrases):
                self.groups.append(group)
                self.vectors.append(vec / _norm(vec))

    def guess(self, texts: list[str]) -> list[tuple[str | None, float, float]]:
        """For each text: (group or None, best score, lead over the runner-up group)."""
        return [(g if ok else None, s1, lead) for g, s1, lead, ok in self.rank(texts)]

    def rank(self, texts: list[str]) -> list[tuple[str, float, float, bool]]:
        """For each text: (closest group, score, lead, confident enough to use)."""
        out = []
        for vec in self.model.embed(texts):
            vec = vec / _norm(vec)
            best: dict[str, float] = {}
            for group, ex in zip(self.groups, self.vectors):
                s = float(vec @ ex)
                if s > best.get(group, -1.0):
                    best[group] = s
            ranked = sorted(best.items(), key=lambda kv: kv[1], reverse=True)
            (g1, s1), (_, s2) = ranked[0], ranked[1]
            ok = s1 >= MIN_SCORE and s1 - s2 >= MIN_MARGIN
            out.append((g1, s1, s1 - s2, ok))
        return out


def _norm(v):
    import numpy as np

    return float(np.linalg.norm(v)) or 1.0


def run(conn, dry_run: bool = False) -> tuple[int, int, list[str]]:
    """Returns (looked at, changed, sample lines for the run summary)."""
    rows = conn.execute(SELECT_SQL).fetchall()
    if not rows:
        return 0, 0, []
    clf = Classifier()
    ranked = clf.rank([event_text(t, v, l) for _, t, v, l in rows])
    changed, lines, shown = 0, [], set()
    for (eid, title, venue, _), (best, score, lead, ok) in zip(rows, ranked):
        group = best if ok else None
        if title not in shown and len(lines) < 60:       # each event once (recurring dates repeat)
            shown.add(title)
            verdict = f"**{best}**" if ok else f"stays Other (closest: {best})"
            lines.append(f"| {title[:60]} | {venue[:35]} | {verdict} | {score:.2f} / +{lead:.2f} |")
        if group and not dry_run:
            conn.execute("update events set category_group = %s, category_source = 'ai' where id = %s",
                         (group, eid))
            changed += 1
    return len(rows), changed, lines


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args(argv)
    from . import db

    conn = db.connect()
    if not db.has_column(conn, "events", "category_source"):
        print("skipped: run migration 0012 first")
        return 0
    looked, changed, lines = run(conn, args.dry_run)
    if not args.dry_run:
        conn.commit()
    note = f"AI categories: looked at {looked} 'Other' events, recategorized {changed}" + (" (dry run)" if args.dry_run else "")
    print(note)
    table = "| Event | Venue | Guess | Score / lead |\n|---|---|---|---|\n" + "\n".join(lines)
    print(table)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(f"\n## {note}\n\nFirst {len(lines)} looked at:\n\n{table}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
