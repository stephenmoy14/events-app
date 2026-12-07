-- Rochester, Minnesota: a third city, hidden (live = false) while it's being built.
-- Run this before the scrape includes Rochester (sources and classics point at this row).
-- Safe to run more than once.
insert into public.cities (slug, name, timezone, live) values
    ('rochester', 'Rochester', 'America/Chicago', false)
on conflict (slug) do update set name = excluded.name, timezone = excluded.timezone;
