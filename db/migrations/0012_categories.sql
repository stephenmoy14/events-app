-- Batch 5: better categories.
-- 1) events.category_source: how each event's category was picked
--    label (the source's own category) · title · venue (known venue list in chicago.yaml)
--    · venue history (the venue's other events) · override (your table below) · ai · none
-- 2) category_overrides: your fixes. Add a row in the Table Editor and the next scrape applies it.
--      match_on 'venue'  pattern 'Sluggers'          → every event at a venue containing "Sluggers"
--      match_on 'title'  pattern 'watch party'       → every event whose title contains it
--      match_on 'event'  pattern '<event id>'        → one event
--    category_group is one of: music comedy theater arts food nightlife sports outdoors
--    family learning community other
-- Safe to run more than once.

alter table events add column if not exists category_source text;

create table if not exists category_overrides (
    id bigint generated always as identity primary key,
    match_on text not null check (match_on in ('venue', 'title', 'event')),
    pattern text not null check (length(trim(pattern)) >= 3),
    category_group text not null check (category_group in
        ('music', 'comedy', 'theater', 'arts', 'food', 'nightlife', 'sports', 'outdoors',
         'family', 'learning', 'community', 'other')),
    note text,
    created_at timestamptz not null default now()
);

-- Only the pipeline (direct database connection) reads it; the website never does.
alter table category_overrides enable row level security;

-- How things are categorized right now (upcoming events):
-- select category_source, category_group, count(*) from upcoming_events u
--   join events e using (id) group by 1, 2 order by 1, 3 desc;
