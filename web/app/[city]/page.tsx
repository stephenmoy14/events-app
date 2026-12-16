import { addDays, chicagoDate, chicagoMidnight, dayDate, dayFormat, isAllDay } from "@/lib/dates";
import { type City, cityOf, isCitySlug, tzOf } from "@/lib/cities";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RememberCity } from "../remember-city";
import { Flag } from "../flag";
import { type DayView, type EventRow, type Filters, getDayView, getNeighborhoods, type NeighborhoodCount, hrefWith, LoadError, PAGE_SIZE, parseFilters } from "@/lib/events";
import { RangeCalendar } from "../calendar";
import { DayPager, DayStrip, dayLabel } from "../day-strip";
import { LoadingDone, StayLink } from "../stay-link";
import { ScrollAnchor } from "../scroll-anchor";
import { type TimeSlot, TimeStrip } from "../time-strip";
import { redirect } from "next/navigation";
import { type Account, filtersQuery, getAccount } from "@/lib/account";
import { Spotlight } from "../spotlight";
import { classicMatcher, getClassics, spotlight } from "@/lib/classics";
import { SaveNudge } from "../account-extras";
import { EventItem } from "../event-item";
import { AppliedFilters } from "../applied";
import { FilterForm } from "../filters";
import { Star } from "../star";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ city: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const longDate = dayFormat({ month: "long", day: "numeric" });

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city: slug } = await params;
  if (!isCitySlug(slug)) return {};
  const city = cityOf(slug);
  return {
    title: `${city.name}, ${city.tagline}`,
    // Cities still being built stay out of search engines.
    robots: city.live ? undefined : { index: false, follow: false },
  };
}

export default async function Page({ params, searchParams }: Props) {
  const { city: slug } = await params;
  if (!isCitySlug(slug)) notFound();
  const city = cityOf(slug);
  const raw = await searchParams;
  const account = await getAccount();
  // A bare visit opens with the signed-in person's default filters for this city, if any.
  if (account.defaultFilters && Object.keys(raw).length === 0) {
    const d = new URLSearchParams(account.defaultFilters);
    const forCity = d.get("city") ?? "chicago";
    d.delete("city");
    if (forCity === city.slug) redirect(`/${city.slug}?${d}`);
  }

  const filters = parseFilters(raw, city.slug);
  let view: DayView;
  let neighborhoods: NeighborhoodCount[];
  let classics: Awaited<ReturnType<typeof getClassics>>;
  try {
    [view, neighborhoods, classics] = await Promise.all([getDayView(filters), getNeighborhoods(city.slug), getClassics(city.slug)]);
  } catch (err) {
    return <LoadFailed err={err} />;
  }
  const { today, day, days, counts, events, total, rangeTotal, searching } = view;
  const dayStart = chicagoMidnight(day, city.tz).toISOString();
  const ongoing = events.filter((e) => e.start_at < dayStart);
  const onDay = events.filter((e) => e.start_at >= dayStart);
  const name = dayLabel(day, today);
  const here = hrefWith(filters, { day });
  const save = (id: string) => ({ signedIn: !!account.user, saved: account.savedIds.has(id), back: here });
  const classicOf = classicMatcher(classics);

  return (
    <>
    {/* First on the page on purpose: keeps the scroll position on every filter change (see the file). */}
    <ScrollAnchor />
    <div className="shell">
      <RememberCity slug={city.slug} />
      <LoadingDone />
      <header className="masthead">
        <h1>
          <span className="city">{city.name}</span>
          <span className="span">{city.tagline}</span>
        </h1>
        <Flag count={view.allTotal} city={city.slug} />
        <p className="summary" aria-live="polite">
          {searching
            ? `${total.toLocaleString("en-US")} ${total === 1 ? "match" : "matches"} for “${filters.q}” ${rangePhrase(filters, days)}`
            : `${rangeTotal.toLocaleString("en-US")} ${rangeTotal === 1 ? "event" : "events"} ${rangePhrase(filters, days)}`}
        </p>
        {view.sample ? (
          <p className="notice">Showing built-in sample events. Set SUPABASE_URL and SUPABASE_ANON_KEY to load real listings.</p>
        ) : null}
      </header>

      <aside className="sidebar">
        <FilterForm
          filters={filters}
          total={rangeTotal}
          day={day}
          neighborhoods={neighborhoods}
          calendar={<RangeCalendar f={filters} today={today} range={[days[0], addDays(days[days.length - 1], 1)]} counts={counts} />}
        />
        <Spotlight c={spotlight(classics, view.today)} />
      </aside>

      <main className="line-area">
        <AppliedFilters f={filters} day={day} range={[days[0], days[days.length - 1]]}>
          <DefaultFilters account={account} filters={filters} here={here} />
        </AppliedFilters>
        <div id="events" className="events-anchor" />
        {searching ? (
          <SearchResults filters={filters} events={events} total={total} days={days} today={today} save={save} classicOf={classicOf} tz={city.tz} />
        ) : (
        <>
        <div className="strips">
          <DayStrip f={filters} days={days} day={day} today={today} counts={counts} />
          {onDay.length > 0 ? (
            <TimeStrip
              key={day}
              slots={timeSlots(onDay, city.tz)}
              moreHref={events.length < total ? hrefWith(filters, { day, limit: Math.min(total, 1500) }) : undefined}
              moreCount={total - events.length}
            />
          ) : null}
        </div>

        <div className="line">
          <section className={day === today ? "stop today" : "stop"} aria-labelledby="day-heading">
            <h2 id="day-heading">
              <span className="marker" aria-hidden="true">{day === today ? <Star /> : null}</span>
              <span className="day">{name}</span>
              <span className="date">{longDate.format(dayDate(day))}</span>
              <span className="count">{total.toLocaleString("en-US")} {total === 1 ? "event" : "events"}</span>
            </h2>

            {events.length === 0 ? (
              <div className="empty">
                <h3>Nothing on {name.toLowerCase() === "today" ? "today" : name} with these filters</h3>
                <p>Pick another day above, or loosen the filters.</p>
                <StayLink href={hrefWith(filters, { day, categories: [], price: "any", times: [], weekendAny: false, neighborhoods: [], regions: [], q: "", classics: false, limit: PAGE_SIZE })}>
                  Show everything on {name}
                </StayLink>
              </div>
            ) : (
              <ul className="events">
                {sortForDay(onDay).map((e) => <EventItem key={e.id} e={e} save={save(e.id)} classic={classicOf(e)} />)}
              </ul>
            )}

            {ongoing.length > 0 ? (
              <>
                <h3 className="sub">Still running</h3>
                <ul className="events">
                  {ongoing.map((e) => <EventItem key={e.id} e={e} untilFor={day} save={save(e.id)} classic={classicOf(e)} />)}
                </ul>
              </>
            ) : null}
          </section>

          {events.length < total ? (
            <div className="more">
              <StayLink href={hrefWith(filters, { day, limit: filters.limit + PAGE_SIZE })}
                busyLabel={<>Loading {Math.min(PAGE_SIZE, total - events.length)} more…</>}>
                Show {Math.min(PAGE_SIZE, total - events.length)} more
              </StayLink>
              <span>
                {events.length.toLocaleString("en-US")} of {total.toLocaleString("en-US")} shown
              </span>
            </div>
          ) : null}
        </div>

        <DayPager f={filters} days={days} day={day} today={today} />
        </>
        )}
      </main>

      {!account.user ? <SaveNudge next={here} /> : null}

      <footer className="colophon">
        <p>{SOURCES_LINE[city.slug]}</p>
        <p><a href="/privacy">Privacy</a></p>
      </footer>
    </div>
    </>
  );
}

const shortDay = dayFormat({ month: "short", day: "numeric" });

const SOURCES_LINE: Record<City["slug"], string> = {
  chicago: "Listings come from Ticketmaster, Eventbrite, the Chicago Public Library, Choose Chicago, the Park District, the Forest Preserves, museums and cultural centers, refreshed every morning. Each event links to its original page for tickets and details.",
  ny: "Listings come from Ticketmaster, Eventbrite, NYC Parks, the city's event permits and museums, refreshed every morning. Each event links to its original page for tickets and details.",
  rochester: "Listings come from the Rochester Public Library, Experience Rochester, Eventbrite and Ticketmaster, refreshed every morning. Each event links to its original page for tickets and details.",
};

function rangePhrase(f: Filters, days: string[]): string {
  switch (f.when) {
    case "today": return "left today";
    case "weekend": return "this weekend";
    case "week": return "in the next 7 days";
    case "month": return "in the next 30 days";
    case "custom": {
      const a = shortDay.format(dayDate(days[0]));
      const b = shortDay.format(dayDate(days[days.length - 1]));
      return days.length === 1 ? `on ${a}` : `from ${a} to ${b}`;
    }
  }
}

function sortForDay(list: EventRow[]) {
  // All-day listings first, then by start time.
  return [...list].sort(
    (a, b) => Number(isAllDay(b.start_at, b.end_at, tzOf(b.city))) - Number(isAllDay(a.start_at, a.end_at, tzOf(a.city))) || a.start_at.localeCompare(b.start_at),
  );
}

/** The day's events per starting hour, for the time strip (all-day listings first). */
function timeSlots(list: EventRow[], tz: string): TimeSlot[] {
  const hour = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" });
  const n = new Map<number | null, number>();
  for (const e of list) {
    const h = isAllDay(e.start_at, e.end_at, tzOf(e.city)) ? null : Number(hour.format(new Date(e.start_at)));
    n.set(h, (n.get(h) ?? 0) + 1);
  }
  return [...n.entries()]
    .sort(([a], [b]) => (a === null ? -1 : b === null ? 1 : a - b))
    .map(([h, c]) => ({ hour: h, n: c }));
}

function LoadFailed({ err }: { err: unknown }) {
  const known = err instanceof LoadError;
  return (
    <div className="shell">
      <main className="line-area">
        <div className="empty">
          <h2>Events didn’t load</h2>
          <p>{known ? err.message : "The event database didn’t answer."}</p>
          <p>{known ? err.hint : "This usually clears up within a minute. Reload the page to try again."}</p>
        </div>
      </main>
    </div>
  );
}

/** "Make these my default": signed-in people can open the site with their usual filters. */
function DefaultFilters({ account, filters, here }: { account: Account; filters: Filters; here: string }) {
  if (!account.user) return null;
  const current = `city=${filters.city}&${filtersQuery(new URLSearchParams(hrefWith(filters).split("?")[1]))}`;
  const isDefault = account.defaultFilters === current ||
    (filters.city === "chicago" && account.defaultFilters === current.replace("city=chicago&", ""));
  return (
    <div className="defaults">
      {isDefault ? (
        <p className="field-note">These are your default filters; the site opens with them.</p>
      ) : (
        <form method="post" action="/api/preferences">
          <input type="hidden" name="query" value={current} />
          <input type="hidden" name="back" value={here} />
          <button type="submit" className="link-button">Make these my default filters</button>
        </form>
      )}
      {account.defaultFilters ? (
        <form method="post" action="/api/preferences">
          <input type="hidden" name="clear" value="1" />
          <input type="hidden" name="back" value={here} />
          <button type="submit" className="link-button quiet">Stop using default filters</button>
        </form>
      ) : null}
    </div>
  );
}

/** A search covers the whole range: matches grouped by day. */
function SearchResults({ filters, events, total, days, today, save, classicOf, tz }: {
  tz: string;
  classicOf: (e: EventRow) => { slug: string; name: string } | null;
  filters: Filters;
  events: EventRow[];
  total: number;
  days: string[];
  today: string;
  save: (id: string) => { signedIn: boolean; saved: boolean; back: string };
}) {
  if (!events.length) {
    return (
      <div className="line">
        <div className="empty">
          <h2>No matches for “{filters.q}”</h2>
          <p>Check the spelling, try a shorter word, or search a longer time range.</p>
          <StayLink href={hrefWith(filters, { q: "", limit: PAGE_SIZE })}>
            Clear the search
          </StayLink>
        </div>
      </div>
    );
  }
  const byDay = new Map<string, EventRow[]>();
  for (const e of events) {
    let d = chicagoDate(new Date(e.start_at), tz);
    if (d < days[0]) d = days[0];
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d)!.push(e);
  }
  return (
    <div className="line">
      {[...byDay.entries()].map(([d, list]) => (
        <section key={d} className={d === today ? "stop today" : "stop"} aria-labelledby={`d-${d}`}>
          <h2 id={`d-${d}`}>
            <span className="marker" aria-hidden="true">{d === today ? <Star /> : null}</span>
            <span className="day">{dayLabel(d, today)}</span>
            <span className="date">{longDate.format(dayDate(d))}</span>
            <span className="count">{list.length} {list.length === 1 ? "match" : "matches"}</span>
          </h2>
          <ul className="events">
            {sortForDay(list).map((e) => <EventItem key={e.id} e={e} save={save(e.id)} classic={classicOf(e)} />)}
          </ul>
        </section>
      ))}
      {events.length < total ? (
        <div className="more">
          <StayLink href={hrefWith(filters, { limit: filters.limit + PAGE_SIZE })}
            busyLabel={<>Loading {Math.min(PAGE_SIZE, total - events.length)} more…</>}>
            Show {Math.min(PAGE_SIZE, total - events.length)} more
          </StayLink>
          <span>{events.length.toLocaleString("en-US")} of {total.toLocaleString("en-US")} shown</span>
        </div>
      ) : null}
    </div>
  );
}
