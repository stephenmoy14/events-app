# Build plan

Full plan lives in the "Chicago Events App — Project Plan" doc. This is the working checklist.
Rule: one source working end to end before adding more. Each phase ends with something runnable.

## Phase 0 — Setup ✅ scaffolded
- [x] Folder structure, Event model, schema, Ticketmaster fetcher, CI skeleton
- [x] `git init`, push to GitHub
- [x] Create Supabase project, run `db/migrations/0001_init.sql` (+ RLS, `0002`)
- [x] Copy `.env.example` → `.env`, add keys

## Phase 1 — Source audit
- [x] Get a Ticketmaster Discovery API key
- [ ] Confirm Eventbrite token works for org/venue lookups
- [ ] Run the scrapeability check on every row in `docs/sources.md` (main ones done 2026-10-26)

## Phase 2 — First source end to end
- [x] `python -m events_pipeline.run --source ticketmaster --dry-run` prints events
- [x] Same without `--dry-run` writes to Postgres
- [x] Rerun creates zero duplicates

## Phase 3 — More sources
- [x] Eventbrite fetcher (by venue / organizer IDs in `config/cities/chicago.yaml`)
- [x] Chicago Public Library (BiblioCommons JSON API)
- [x] Choose Chicago (WordPress Events Calendar REST API; reusable for other WP sites)
- [x] Snapshot test per parser in `pipeline/tests/fixtures/`
- [x] Run `db/migrations/0003_phase3_sources.sql` in Supabase
- [x] Dry-run then real-run `chicago_public_library` and `choose_chicago`
- [x] Eventbrite enabled with venue and organizer IDs
- [ ] Swap the hand-written Eventbrite fixture for a real response

## Phase 4 — Schedule and health
- [x] Daily GitHub Actions run (`.github/workflows/scrape.yml`, ~4–5am Chicago)
- [x] Per-source cadence: daily sources about once a day, weekly ones about once a week (`health.py`)
- [x] Retries for timeouts, 429 and 5xx with backoff (`sources/base.py`)
- [x] `scrape_runs` row every run; stuck "running" rows closed out; `source_health` view (`0004`)
- [x] Run summary table on each Actions run; the run fails (and GitHub emails you) after 3 failures in a row
- [x] Run `db/migrations/0004_source_health.sql` in Supabase
- [x] Put the repo on GitHub, add secrets, run it once by hand from the Actions tab (Session pooler URL for `DATABASE_URL`)

## Phase 5 — Dedupe, categories, neighborhoods
- [x] Cross-source matching: title + start time (±30 min) + venue; showtimes stay separate; all-day listings attach to the earliest showtime (`dedupe.py`)
- [x] Best listing stays visible (timed over all-day, then source order in config); runs after every scrape
- [x] Ended events and events missing for 2 runs hidden (`upcoming_events` view)
- [x] Fixed category groups: music, comedy, theater, arts, food, nightlife, sports, outdoors, family, learning, community, other (`enrich.py`)
- [x] `neighborhood` from lat/lon using the city's 77 community areas
- [ ] Run `db/migrations/0005_categories_dedupe.sql` in Supabase
- [ ] `python -m events_pipeline.dedupe` to preview groups, then a `--force` run to backfill
- [ ] Commit `config/cities/chicago_community_areas.geojson` (downloaded on first run)
- [ ] Spot-check `select category, category_group, count(*) ... group by 1, 2` and tune rules
- [ ] Later: manual merge/split overrides for the odd wrong match

## Phase 6 — Website
- [x] Next.js app in `web/` reading `upcoming_events` server-side (anon key, cached 15 min)
- [x] Day-by-day list drawn as an 'L' line; today marked with the flag star
- [x] Filters in the URL: when (today / weekend / 7 / 30 days), categories, free, neighborhood, search
- [x] Works without JavaScript; mobile-first; sample data when Supabase isn't configured
- [x] CI: typecheck, build and screenshots on every push (`.github/workflows/web.yml`)
- [x] Run `db/migrations/0006_web.sql` and `0007` in Supabase
- [x] Deploy on Vercel (lastminuteplanners.vercel.app; the old events-app-chicago.vercel.app redirects there)
- [x] Day strip + arrows, custom date range, price ranges, time of day with weekend override
- [ ] Check it on your phone with real data; note what's annoying

## Phase 7 — Showcase
- [ ] Write-up + architecture diagram on the personal website

## Phase 8 — Accounts and own API
The event chatbot was designed and built, then dropped (2026-11-11): not enough gain over
the filters. The design stays in the project doc for reference.
- [x] Own API routes: `/api/events`, `/api/days`, `/api/saved`, `/api/preferences`
- [x] Email-link sign-in (Supabase Auth); save star on events; `/saved`; default filters
- [ ] Run `db/migrations/0008_day_counts.sql` and `0009_accounts.sql`
- [ ] Supabase Auth → URL Configuration: Site URL + redirect URL for the Vercel domain
- [ ] Sign in, save a few events, set default filters

## Open questions (from the plan)
- [ ] Categories that matter most?
- [ ] Neighborhoods or distance from home?
- [ ] Personal-only or public?
- [ ] Confirm stack: Python + TS (scaffolded this way)
- [ ] Mobile-first or desktop?

## Phase 12 — Make it a night
An event (optional), a place to eat and one more thing nearby, as one plan. Started as a
coworker's "pick 3" idea; built first, business questions later. Project doc: Phase 12.
- [x] `/<city>/night`: start from an event (button on event pages), a classic (button on classic pages), "Near me", a tapped pin, or the "Night out" tab
- [x] Three slots (Event optional, Eat, Do); 4 picks each by walking distance, more behind "Show more"; Swap / Remove
- [x] Walking radius 0.5 mi (1 mi when thin); "Include a short ride" toggle widens to 2.5 mi, labeled "short ride"
- [x] Map (Leaflet + OpenStreetMap tiles): start pin, event / eat / do pins in their own color and shape, chosen stops numbered and joined, walking and ride circles; list and map highlight each other
- [x] Timing: evening event → eat ~90 min before; daytime event → eat after
- [x] `/<city>/plan?...`: the plan to share (the address is the plan), Google Maps links per leg (Walk + Transit; Walk + Drive in Rochester) and for the whole night
- [x] Save plans to an account (shown under Saved)
- [x] Counts in `night_stats` (no personal data); weekly totals in the `night_stats_weekly` view
- [ ] Run `db/migrations/0020_night_out.sql` in Supabase (until then counting and saving do nothing; everything else works)
- [ ] Later: opening hours (OSM `opening_hours` isn't in `places` yet), "Surprise me", more Do options, station badges from GTFS

## Phase 13 — Groups
- [x] Quick fixes: loading skeletons, ⋯ menu icons, city switch keeps your section (PR #6)
- [x] Lists → Groups; Saved → "Just me" (private group). Tabs: Events, Classics, Plan, Groups
- [x] Items keep a copy of the event (title, time, venue, city, link) so Past survives cleanup; events can be pruned later
- [x] Plans can be added to any group (Plan page → "Add to group")
- [x] Upcoming / Past tabs; "I'm in" (upcoming), "I went" + note (past), per person; anyone in a group can remove items
- [x] Invite by link or by email (opens your mail app with the link)
- [x] Profiles table (name and picture from sign-in), shown only to groupmates
- [ ] Run `db/migrations/0021_groups.sql` (moves saved events and saved plans into Just me)
- [ ] Profiles page, Wrapped
- [x] Profile page (`/me`): name, picture, home city, groups, Wrapped teaser, sign out; the top bar shows your picture
- [x] Wrapped (`/wrapped/<year>`): from your "I went" marks across all cities, plus a card image to save and share
- [ ] Run `db/migrations/0022_wrapped.sql` (items keep neighborhood, category and location for Wrapped)
- [x] Opening hours from OpenStreetMap (Places refresh); Plan leaves out places known to be closed when you'd eat
- [x] Monthly "Cleanup" workflow deletes events that ended 90+ days ago (groups keep their copies)
- [x] More icons: event page, classic page, plan directions, group invites
- [ ] Run `db/migrations/0023_hours_cleanup.sql`, then run "Places refresh" once by hand to fill in hours
