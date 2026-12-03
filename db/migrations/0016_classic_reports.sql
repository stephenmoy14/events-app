-- Keeping Chicago Classics accurate (Phase 9, step 5). Safe to run more than once.
--
-- 1) classics.check_flags: closure signals from the weekly check (city inspections,
--    OpenStreetMap, the website). Flags only; status changes are still yours.
-- 2) classic_reports: "Closed or something wrong?" reports from visitors. Anyone can send one;
--    nobody can read them through the website. Review them in the Table Editor and tick
--    "resolved" when done. Open reports also show in the weekly check's summary.

alter table public.classics add column if not exists check_flags text[] not null default '{}';

create table if not exists public.classic_reports (
    id bigint generated always as identity primary key,
    slug text not null references public.classics (slug) on delete cascade,
    kind text not null check (kind in ('closed', 'temporarily_closed', 'moved', 'other')),
    note text check (note is null or length(note) <= 500),
    created_at timestamptz not null default now(),
    resolved boolean not null default false
);
create index if not exists classic_reports_open on public.classic_reports (resolved, created_at);

alter table public.classic_reports enable row level security;
drop policy if exists "anyone can report" on public.classic_reports;
create policy "anyone can report" on public.classic_reports for insert to anon, authenticated
    with check (resolved = false);
grant insert on public.classic_reports to anon, authenticated;
