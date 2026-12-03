-- Chicago Classics (Phase 9). The writing comes from config/cities/chicago_classics.yaml and
-- is synced by the nightly pipeline. The status columns are yours: change them in the Table
-- Editor (status: open · temporarily_closed · closed; status_note e.g. "Back in March";
-- status_until a date). The sync never touches them. Safe to run more than once.

create table if not exists public.classics (
    slug text primary key,
    name text not null,
    type text not null check (type in ('eat', 'drink', 'music', 'see', 'architecture', 'outdoors', 'neighborhood', 'experience')),
    tags text[] not null default '{}',
    area text not null,
    community_area text,
    address text not null,
    lat double precision,
    lon double precision,
    since int,
    why text not null,
    tips text[] not null default '{}',
    website text,
    ages text not null default 'all' check (ages in ('all', '21+')),
    months int[],                                  -- seasonal: months open (1–12); null = year-round
    in_file boolean not null default true,         -- false once removed from the file (kept, hidden)
    -- live status, never overwritten by the sync
    status text not null default 'open' check (status in ('open', 'temporarily_closed', 'closed')),
    status_note text,
    status_until date,
    last_checked date,
    synced_at timestamptz not null default now()
);

alter table public.classics enable row level security;
drop policy if exists "anyone reads classics" on public.classics;
create policy "anyone reads classics" on public.classics for select to anon, authenticated using (true);
grant select on public.classics to anon, authenticated;
