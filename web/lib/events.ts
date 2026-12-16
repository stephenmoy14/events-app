import { type CitySlug, CITIES, DEFAULT_CITY } from "./cities";
import { addDays, chicagoDate, chicagoMidnight, hoursCovered, PRICE_OPTIONS, type PriceKey, rangeFor, TIME_OPTIONS, type TimeKey, type When, WHEN_OPTIONS, weekday } from "./dates";
import { CATEGORIES, isCategory, type CategoryKey } from "./categories";
import { areasFor, regionAreas, regionFor, regionNames } from "./neighborhoods";
import { SAMPLE_EVENTS, SAMPLE_NEIGHBORHOODS } from "./sample";
import { classicMatcher, getClassics } from "./classics";

export type EventRow = {
  id: string;
  city?: string;          // the event's city (missing on rows from before multi-city = Chicago)
  title: string;
  start_at: string;
  end_at: string | null;
  venue_name: string | null;
  neighborhood: string | null;
  price_min: number | null;
  price_max: number | null;
  is_free: boolean | null;
  category_group: string | null;
  url: string;
  source_name: string;
  lat?: number | null;
  lon?: number | null;
};

export type Filters = {
  when: When;
  from: string | null;  // custom range (YYYY-MM-DD, inclusive)
  to: string | null;
  pick: boolean;        // custom range: start chosen, waiting for the end date
  day: string | null;   // requested day; clamped to the range
  categories: CategoryKey[];
  price: PriceKey;
  times: TimeKey[];
  weekendAny: boolean;  // "Weekends: any time": the time-of-day filter applies Mon–Fri only
  neighborhoods: string[];  // community areas (any of them)
  regions: string[];        // whole sides of town / boroughs (any of them), on top of neighborhoods
  q: string;
  classics: boolean;    // only events at the city's classics (matched the way the ★ badge is)
  limit: number;
  city: CitySlug;
};

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

export const PAGE_SIZE = 150;
export const WINDOW_DAYS = 61; // calendar covers today + 60 (matches the upcoming_events view)
const COLUMNS =
  "id,title,start_at,end_at,venue_name,neighborhood,price_min,price_max,is_free,category_group,url,source_name,lat,lon,city";

type Params = Record<string, string | string[] | undefined>;

/** PostgREST "in" list with each value quoted (names can contain spaces or apostrophes). */
const inList = (values: string[]) => `in.(${values.map((v) => `"${v.replace(/["\\]/g, "")}"`).join(",")})`;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const all = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

export function parseFilters(params: Params, city: CitySlug = DEFAULT_CITY): Filters {
  const when = first(params.when);
  const day = first(params.day);
  const limit = Number.parseInt(first(params.limit), 10);
  const price = first(params.price) || (first(params.free) === "1" ? "free" : "any"); // free=1: older links
  const raw = parseRaw(params, when, day, limit, price);
  const names = regionNames(city);
  let regions = names.filter((r) => all(params.region).includes(r));
  let q = raw.q;
  let neighborhoods = raw.neighborhoods;
  // Searching a region ("Brooklyn", "south side") or a neighborhood ("Pilsen") means filtering by it.
  const region = regionFor(q, city);
  const areas = region ? [] : areasFor(q, city);
  if (region) { regions = names.filter((r) => r === region || regions.includes(r)); q = ""; }
  else if (areas.length) { neighborhoods = [...new Set([...neighborhoods, ...areas])]; q = ""; }
  // Every kind ticked is the same as no kind filter; the same for every time of day.
  if (raw.categories.length && CATEGORIES.every((c) => raw.categories.includes(c.key))) raw.categories = [];
  if (raw.times.length && TIME_OPTIONS.every((t) => raw.times.includes(t.key))) raw.times = [];
  // A neighborhood inside a chosen region adds nothing.
  const covered = new Set(regions.flatMap((r) => regionAreas(r, city)));
  neighborhoods = neighborhoods.filter((h) => !covered.has(h));
  return { ...raw, q, neighborhoods, regions, city };
}

/** Every neighborhood the Where filter allows: the ones picked plus all of each picked region. */
export function placeList(f: Filters): string[] {
  return [...new Set([...f.regions.flatMap((r) => regionAreas(r, f.city)), ...f.neighborhoods])];
}

function parseRaw(params: Params, when: string, day: string, limit: number, price: string): Omit<Filters, "city" | "regions"> {
  return {
    when: (WHEN_OPTIONS.some((w) => w.key === when) ? when : "week") as When,
    from: isDate(first(params.from)) ? first(params.from) : null,
    to: isDate(first(params.to)) ? first(params.to) : null,
    pick: first(params.pick) === "1",
    day: isDate(day) ? day : null,
    categories: [...new Set(all(params.cat).filter(isCategory))],
    price: (PRICE_OPTIONS.some((p) => p.key === price) ? price : "any") as PriceKey,
    times: all(params.time).filter((t): t is TimeKey => TIME_OPTIONS.some((o) => o.key === t)),
    weekendAny: first(params.wkend) === "1",
    neighborhoods: all(params.hood).map((h) => h.slice(0, 80)).filter(Boolean).slice(0, 30),
    // PostgREST filter syntax uses , ( ) " * \ — drop them from free text.
    classics: first(params.cl) === "1",
    q: first(params.q).replace(/[,()"*\\%]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80),
    limit: Number.isFinite(limit) && limit > 0 ? Math.min(limit, 1500) : PAGE_SIZE,
  };
}

/** Build a link to the page with some filters changed. */
export function hrefWith(f: Filters, change: Partial<Filters> = {}, hash = ""): string {
  const g = { ...f, ...change };
  const p = new URLSearchParams();
  p.set("when", g.when);
  if (g.when === "custom") {
    if (g.from) p.set("from", g.from);
    if (g.to) p.set("to", g.to);
    if (g.pick) p.set("pick", "1");
  }
  if (g.day) p.set("day", g.day);
  g.categories.forEach((c) => p.append("cat", c));
  if (g.price !== "any") p.set("price", g.price);
  g.times.forEach((t) => p.append("time", t));
  if (g.weekendAny) p.set("wkend", "1");
  g.regions.forEach((r) => p.append("region", r));
  g.neighborhoods.forEach((h) => p.append("hood", h));
  if (g.q) p.set("q", g.q);
  if (g.classics) p.set("cl", "1");
  if (g.limit !== PAGE_SIZE) p.set("limit", String(g.limit));
  return `/${g.city}?${p}${hash}`;
}

export type DayView = {
  today: string;
  days: string[];               // the range shown in the strip
  day: string;                  // the selected day
  counts: Record<string, number>; // events per day, today .. today+30, with filters
  events: EventRow[];           // selected day
  total: number;                // selected day
  rangeTotal: number;           // whole range (each event once)
  allTotal: number;             // everything in the 60-day window, no filters (header count)
  sample: boolean;
  searching: boolean;           // events cover the whole range (a search is on)
};

export function supabaseConfig() {
  // Tolerate copy-paste extras: spaces, newlines, surrounding quotes, a trailing slash.
  const clean = (v: string | undefined) => v?.trim().replace(/^["']|["']$/g, "").trim();
  const url = clean(process.env.SUPABASE_URL)?.replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
  const key = clean(process.env.SUPABASE_ANON_KEY);
  return url && key ? { url, key } : null;
}

/** A failed Supabase request, with a plain-language hint about the likely fix. */
export class LoadError extends Error {
  constructor(public status: number, body: string) {
    let detail = body;
    try {
      const j = JSON.parse(body);
      detail = [j.message, j.hint, j.details].filter(Boolean).join(" ");
    } catch {}
    super(`Supabase answered ${status}: ${detail.slice(0, 300)}`);
  }
  get hint(): string {
    if (this.status === 401 || this.status === 403)
      return "Check SUPABASE_ANON_KEY in the Vercel project settings (use the publishable/anon key), then redeploy.";
    if (this.status === 404)
      return "Something the site reads wasn't found. Check SUPABASE_URL and that every file in db/migrations has been run.";
    return "Check the Vercel environment variables and the Supabase migrations.";
  }
}

export async function getDayView(f: Filters, now = new Date()): Promise<DayView> {
  const tz = CITIES[f.city].tz;
  const mid = (d: string) => chicagoMidnight(d, tz);
  const today = chicagoDate(now, tz);
  const [from, to] = rangeFor(f.when, today, f);
  const days: string[] = [];
  for (let d = from; d < to; d = addDays(d, 1)) days.push(d);
  const day = f.day && days.includes(f.day) ? f.day : days[0];

  // The selected day: from its midnight (or now, for today) to the next midnight.
  // With a search, the whole range instead (results are grouped by day on the page).
  const searching = !!f.q;
  const startIso = searching
    ? (from === today ? now.toISOString() : mid(from).toISOString())
    : day === today ? now.toISOString() : mid(day).toISOString();
  const endIso = searching ? mid(to).toISOString() : mid(addDays(day, 1)).toISOString();

  // Classics only: the events at a classic's spot. The database narrows it to small boxes around
  // each classic; the same matcher as the ★ badge then makes the call (name and distance).
  const classicOf = f.classics ? classicMatcher(await getClassics(f.city)) : null;

  const cfg = supabaseConfig();
  if (!cfg) return sampleView(f, now, today, days, day, startIso, endIso, tz, classicOf);
  const boxes = f.classics ? await classicBoxes(f.city) : null;
  if (boxes && !boxes.length) {
    return { today, days, day, counts: {}, events: [], total: 0, rangeTotal: 0, allTotal: 0, sample: false, searching };
  }

  const qs = new URLSearchParams();
  qs.set("select", COLUMNS);
  qs.set("city", `eq.${f.city}`);
  qs.set("start_at", `lt.${endIso}`);
  const conditions = [`or(start_at.gte.${startIso},end_at.gte.${startIso})`];
  if (f.q) conditions.push(`or(title.ilike.*${f.q}*,venue_name.ilike.*${f.q}*,neighborhood.ilike.*${f.q}*)`);
  if (f.price === "free") qs.set("is_free", "is.true");
  else if (f.price !== "any") conditions.push(`or(is_free.is.true,price_min.lt.${f.price})`);
  // Time of day: the event is happening during a picked slot (its `hours` overlap the slot's).
  if (searching && f.times.length) {
    const h = `hours.ov.{${allowedHours(f.times).join(",")}}`;
    conditions.push(f.weekendAny ? `or(start_dow.in.(6,7),${h})` : h);
  } else {
    const hours = timeFilterHours(f, day);
    if (hours) qs.set("hours", `ov.{${hours.join(",")}}`);
  }
  if (boxes) conditions.push(`or(${boxes.join(",")})`);
  qs.set("and", `(${conditions.join(",")})`);
  if (f.categories.length) qs.set("category_group", `in.(${f.categories.join(",")})`);
  const places = placeList(f);
  if (places.length) qs.set("neighborhood", inList(places));
  qs.set("order", "start_at.asc,title.asc");
  qs.set("limit", String(classicOf ? CLASSIC_FETCH : f.limit));

  // The whole range, counted once per event (for the header).
  const rs = new URLSearchParams();
  const rangeStart = from === today ? now.toISOString() : mid(from).toISOString();
  rs.set("select", "id");
  rs.set("city", `eq.${f.city}`);
  rs.set("start_at", `lt.${mid(to).toISOString()}`);
  const rc = [`or(start_at.gte.${rangeStart},end_at.gte.${rangeStart})`];
  if (f.q) rc.push(`or(title.ilike.*${f.q}*,venue_name.ilike.*${f.q}*,neighborhood.ilike.*${f.q}*)`);
  if (f.price === "free") rs.set("is_free", "is.true");
  else if (f.price !== "any") rc.push(`or(is_free.is.true,price_min.lt.${f.price})`);
  if (f.times.length) {
    const h = `hours.ov.{${allowedHours(f.times).join(",")}}`;
    rc.push(f.weekendAny ? `or(start_dow.in.(6,7),${h})` : h);
  }
  if (boxes) rc.push(`or(${boxes.join(",")})`);
  rs.set("and", `(${rc.join(",")})`);
  if (f.categories.length) rs.set("category_group", `in.(${f.categories.join(",")})`);
  if (places.length) rs.set("neighborhood", inList(places));
  rs.set("limit", "1");

  const headers = { apikey: cfg.key, "Content-Type": "application/json" };
  // Always fresh: one quick query per view, and a bad moment can't get stuck in a cache.
  const [eventsRes, countsRes, rangeRes, allRes] = await Promise.all([
    fetch(`${cfg.url}/rest/v1/upcoming_events?${qs}`, { headers: { ...headers, Prefer: "count=exact" }, cache: "no-store" }),
    classicOf ? classicCounts(cfg, f, rc, places, today, now, tz, classicOf) : fetch(`${cfg.url}/rest/v1/rpc/event_day_counts`, {
      method: "POST",
      headers,
      cache: "no-store",
      body: JSON.stringify({
        p_from: today,
        p_to: addDays(today, WINDOW_DAYS),
        p_cats: f.categories.length ? f.categories : null,
        p_price: f.price,
        p_hoods: places.length ? places : null,
        p_q: f.q || null,
        p_hours: f.times.length ? allowedHours(f.times) : null,
        p_weekend_any: f.weekendAny,
        p_city: f.city,
      }),
    }),
    fetch(`${cfg.url}/rest/v1/upcoming_events?${rs}`, { headers: { ...headers, Prefer: "count=exact" }, cache: "no-store" }),
    fetch(`${cfg.url}/rest/v1/upcoming_events?select=id&limit=1&city=eq.${f.city}`, { headers: { ...headers, Prefer: "count=exact" }, next: { revalidate: 300 } }),
  ]);
  if (!eventsRes.ok) throw new LoadError(eventsRes.status, await eventsRes.text());
  // Counts are a nice-to-have: without them (e.g. before migration 0008) the page still works.
  const countRows = countsRes.ok ? ((await countsRes.json()) as { day: string; events: number }[]) : [];
  if (!countsRes.ok) console.error("event_day_counts failed", countsRes.status, (await countsRes.text()).slice(0, 200));

  let events = (await eventsRes.json()) as EventRow[];
  let total = Number(eventsRes.headers.get("content-range")?.split("/")[1] ?? events.length);
  if (classicOf) {
    events = events.filter((e) => classicOf(e));
    total = events.length;
    events = events.slice(0, f.limit);
  }
  const counts: Record<string, number> = {};
  for (const r of countRows) counts[r.day] = Number(r.events);
  const rangeTotal = rangeRes.ok ? Number(rangeRes.headers.get("content-range")?.split("/")[1]) : NaN;
  const dayTotal = Number.isFinite(total) ? total : events.length;
  const allTotal = allRes.ok ? Number(allRes.headers.get("content-range")?.split("/")[1]) : NaN;
  return {
    today, days, day, counts, events, total: dayTotal,
    rangeTotal: Number.isFinite(rangeTotal) ? rangeTotal : dayTotal,
    allTotal: Number.isFinite(allTotal) ? allTotal : 0,
    sample: false,
    searching,
  };
}

const CLASSIC_FETCH = 1000;

/** A small box (about 0.1 mile) around each classic spot, as PostgREST conditions. */
async function classicBoxes(city: CitySlug): Promise<string[]> {
  return (await getClassics(city))
    .filter((c) => c.type !== "neighborhood" && c.lat != null && c.lon != null)
    .map((c) => `and(lat.gte.${(c.lat - 0.0015).toFixed(5)},lat.lte.${(c.lat + 0.0015).toFixed(5)},lon.gte.${(c.lon - 0.002).toFixed(5)},lon.lte.${(c.lon + 0.002).toFixed(5)})`);
}

/**
 * Events per day for "Classics only" (the counts function in the database doesn't know about
 * classics): the window's events near a classic, matched here, counted on each day they run.
 * Returns a Response so it slots in where the database call would be.
 */
async function classicCounts(
  cfg: { url: string; key: string }, f: Filters, rc: string[], places: string[], today: string, now: Date, tz: string,
  classicOf: (e: EventRow) => unknown,
): Promise<Response> {
  const last = addDays(today, WINDOW_DAYS - 1);
  const cs = new URLSearchParams();
  cs.set("select", "start_at,end_at,venue_name,lat,lon");
  cs.set("city", `eq.${f.city}`);
  cs.set("start_at", `lt.${chicagoMidnight(addDays(today, WINDOW_DAYS), tz).toISOString()}`);
  // Same conditions as the range count, but from now to the end of the window.
  const c = rc.map((x) => (x.startsWith("or(start_at.gte.") ? `or(start_at.gte.${now.toISOString()},end_at.gte.${now.toISOString()})` : x));
  cs.set("and", `(${c.join(",")})`);
  if (f.categories.length) cs.set("category_group", `in.(${f.categories.join(",")})`);
  if (f.price === "free") cs.set("is_free", "is.true");
  if (places.length) cs.set("neighborhood", inList(places));
  cs.set("limit", "5000");
  const r = await fetch(`${cfg.url}/rest/v1/upcoming_events?${cs}`, { headers: { apikey: cfg.key }, cache: "no-store" }).catch(() => null);
  if (!r?.ok) return new Response("[]", { status: r?.status ?? 500 });
  const counts: Record<string, number> = {};
  for (const e of (await r.json()) as EventRow[]) {
    if (!classicOf(e)) continue;
    let d = chicagoDate(new Date(e.start_at), tz);
    const end = e.end_at ? chicagoDate(new Date(e.end_at), tz) : d;
    if (d < today) d = today;
    for (; d <= end && d <= last; d = addDays(d, 1)) counts[d] = (counts[d] ?? 0) + 1;
  }
  return new Response(JSON.stringify(Object.entries(counts).map(([day, events]) => ({ day, events }))), { status: 200 });
}

function allowedHours(times: TimeKey[]): number[] {
  return TIME_OPTIONS.filter((o) => times.includes(o.key)).flatMap((o) => [...o.hours]);
}

/** Hours to keep on this day, or null when the time-of-day filter doesn't apply to it. */
export function timeFilterHours(f: Filters, day: string): number[] | null {
  if (!f.times.length) return null;
  const dow = weekday(day);
  if (f.weekendAny && (dow === 0 || dow === 6)) return null;
  return allowedHours(f.times);
}

export type NeighborhoodCount = { name: string; events: number };

/** Neighborhoods with upcoming events (next 60 days) and how many each has. */
export async function getNeighborhoods(city: CitySlug = DEFAULT_CITY): Promise<NeighborhoodCount[]> {
  const cfg = supabaseConfig();
  if (!cfg) {
    if (city !== "chicago") return [];
    const n: Record<string, number> = {};
    for (const e of SAMPLE_EVENTS) if (e.row.neighborhood) n[e.row.neighborhood] = (n[e.row.neighborhood] ?? 0) + 1;
    return SAMPLE_NEIGHBORHOODS.map((name) => ({ name, events: n[name] ?? 1 }));
  }
  const res = await fetch(`${cfg.url}/rest/v1/upcoming_neighborhoods?select=neighborhood,events&order=neighborhood.asc&city=eq.${city}`, {
    headers: { apikey: cfg.key },
    next: { revalidate: 900 },
  });
  if (!res.ok) return []; // the filter just won't offer neighborhoods
  return ((await res.json()) as { neighborhood: string; events: number }[]).map((r) => ({ name: r.neighborhood, events: Number(r.events) }));
}

// ---------------------------------------------------------------- sample data (no Supabase)

function sampleView(f: Filters, now: Date, today: string, days: string[], day: string, startIso: string, endIso: string, tz: string,
  classicOf: ((e: EventRow) => unknown) | null = null): DayView {
  const mid = (d: string) => chicagoMidnight(d, tz);
  if (f.city !== "chicago") return { today, days, day, counts: {}, events: [], total: 0, rangeTotal: 0, allTotal: 0, sample: true, searching: !!f.q };
  const q = f.q.toLowerCase();
  const rows = SAMPLE_EVENTS.map((e) => {
    const s = mid(addDays(today, e.day)).getTime() + e.minutes * 60_000;
    return {
      ...e.row,
      start_at: new Date(s).toISOString(),
      end_at: e.durationMinutes ? new Date(s + e.durationMinutes * 60_000).toISOString() : null,
    };
  })
    .filter((e) => !f.categories.length || f.categories.includes((e.category_group ?? "other") as CategoryKey))
    .filter((e) => f.price === "any" || !!e.is_free || (f.price !== "free" && e.price_min != null && e.price_min < Number(f.price)))
    .filter((e) => { const p = placeList(f); return !p.length || p.includes(e.neighborhood ?? ""); })
    .filter((e) => !q || [e.title, e.venue_name, e.neighborhood].some((v) => v?.toLowerCase().includes(q)))
    .filter((e) => !classicOf || classicOf(e))
    .sort((a, b) => a.start_at.localeCompare(b.start_at));

  const timeOk = (e: EventRow, d: string) => {
    const hours = timeFilterHours(f, d);
    return !hours || hoursCovered(e.start_at, e.end_at, tz).some((h) => hours.includes(h));
  };
  const overlaps = (e: EventRow, s: string, end: string, d: string) =>
    e.start_at < end && (e.end_at ?? e.start_at) >= s && timeOk(e, d);
  const counts: Record<string, number> = {};
  for (let i = 0; i < WINDOW_DAYS; i++) {
    const d = addDays(today, i);
    const s = d === today ? now.toISOString() : mid(d).toISOString();
    const n = rows.filter((e) => overlaps(e, s, mid(addDays(d, 1)).toISOString(), d)).length;
    if (n) counts[d] = n;
  }
  const events = rows.filter((e) => overlaps(e, startIso, endIso, day));
  const rangeTotal = rows.filter((e) =>
    days.some((d) => overlaps(e, d === today ? now.toISOString() : mid(d).toISOString(), mid(addDays(d, 1)).toISOString(), d)),
  ).length;
  const list = f.q ? rows.filter((e) => days.some((d) => overlaps(e, d === today ? now.toISOString() : mid(d).toISOString(), mid(addDays(d, 1)).toISOString(), d))) : events;
  return { today, days, day, counts, events: list.slice(0, f.limit), total: list.length, rangeTotal, allTotal: SAMPLE_EVENTS.length, sample: true, searching: !!f.q };
}



/** Upcoming events by id (for device saves, event pages and calendar files). */
export async function getEventsByIds(ids: string[]): Promise<EventRow[]> {
  const cfg = supabaseConfig();
  if (!cfg) {
    // Sample mode: look through each day of the sample.
    const found = new Map<string, EventRow>();
    for (let i = 0; i < 10; i++) {
      const d = addDays(chicagoDate(new Date()), i);
      const view = await getDayView({ ...parseFilters({ when: "month", day: d }), limit: 500 });
      for (const e of view.events) if (ids.includes(e.id)) found.set(e.id, e);
    }
    return [...found.values()];
  }
  const clean = ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200);
  if (!clean.length) return [];
  const qs = new URLSearchParams({ select: COLUMNS, id: `in.(${clean.join(",")})`, order: "start_at.asc" });
  const res = await fetch(`${cfg.url}/rest/v1/upcoming_events?${qs}`, { headers: { apikey: cfg.key }, cache: "no-store" });
  if (!res.ok) throw new LoadError(res.status, await res.text());
  return (await res.json()) as EventRow[];
}
