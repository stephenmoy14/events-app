"""Category fixes that look across the whole table, run after every scrape.

1. Venue history: an event still in "Other" at a venue whose other events are mostly one
   kind (at least 3 events, 70% the same group) takes that group.
2. Overrides: rows you add to the category_overrides table in Supabase always win.
   match_on 'venue' or 'title' matches text anywhere in the name (ignoring case);
   'event' matches one event's id. Most specific wins: event > title > venue.

Only upcoming events are touched. Each change records how in events.category_source.
"""
from __future__ import annotations

UPCOMING = "coalesce(e.end_at, e.start_at) > now()"

VENUE_HISTORY_SQL = f"""
with venue_groups as (
    select lower(venue_name) as v, category_group as g, count(*) as n
    from events
    where venue_name is not null and category_group <> 'other' and duplicate_of is null
      and coalesce(end_at, start_at) > now() - interval '180 days'
    group by 1, 2
), totals as (
    select v, sum(n) as total, max(n) as top from venue_groups group by v
), picks as (
    select vg.v, vg.g from venue_groups vg join totals t using (v)
    where vg.n = t.top and t.total >= 3 and vg.n >= 0.7 * t.total
)
update events e set category_group = p.g, category_source = 'venue history'
from picks p
where lower(e.venue_name) = p.v and e.category_group = 'other' and {UPCOMING}
"""

OVERRIDE_SQL = {
    "venue": f"""update events e set category_group = o.category_group, category_source = 'override'
        from category_overrides o
        where o.match_on = 'venue' and e.venue_name ilike '%' || o.pattern || '%' and {UPCOMING}""",
    "title": f"""update events e set category_group = o.category_group, category_source = 'override'
        from category_overrides o
        where o.match_on = 'title' and e.title ilike '%' || o.pattern || '%' and {UPCOMING}""",
    "event": f"""update events e set category_group = o.category_group, category_source = 'override'
        from category_overrides o
        where o.match_on = 'event' and e.id::text = trim(o.pattern) and {UPCOMING}""",
}


def run(conn) -> str:
    """Applies both passes; returns a short note for the run summary."""
    from .db import has_column

    if not has_column(conn, "events", "category_source"):
        return "skipped (run migration 0012)"
    by_venue = conn.execute(VENUE_HISTORY_SQL).rowcount
    overridden = 0
    for kind in ("venue", "title", "event"):          # most specific last, so it wins
        overridden += conn.execute(OVERRIDE_SQL[kind]).rowcount
    return f"{by_venue} from venue history, {overridden} overrides"
