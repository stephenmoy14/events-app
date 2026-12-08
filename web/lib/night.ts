/**
 * "Make it a night" (Phase 12): an event, a place to eat and one more thing nearby, as one
 * plan. A plan is just its address (/chicago/night?date=…&e=…&eat=…&do=…), so it can be
 * shared without saving anything; signed-in people can also keep plans in their account.
 *
 * Keys in the address: e = event id; eat = "c:<classic slug>" or "p:<OSM id>";
 * do = "c:<classic slug>"; at = "lat,lon" (the starting pin when there's no event).
 */
import { type City, type CitySlug } from "./cities";
import { addDays, chicagoDate, chicagoMidnight, formatTime, isAllDay } from "./dates";
import { type EventRow, supabaseConfig } from "./events";
import { type Classic, goodNow, miles } from "./classics";
import { type Place } from "./places";

export const WALK_MI = 0.5;       // walking distance
export const WALK_WIDE_MI = 1;    // widened when fewer than 3 are within walking distance
export const RIDE_MI = 2.5;       // "Include a short ride"
export const DAYS_AHEAD = 60;

export type At = { lat: number; lon: number };
export type NightParams = { date: string; e?: string; eat?: string; do?: string; at?: At; ride: boolean };

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const KEY = /^(c:[a-z0-9-]{2,60}|p:(node|way|relation)\/\d{1,15})$/;
const UUID = /^[0-9a-f-]{36}$/i;
const SAMPLE_ID = /^sample-\d{1,3}$/;

export function parseAt(s: string): At | undefined {
  const m = s.match(/^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return undefined;
  const lat = Number(m[1]), lon = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : undefined;
}
export const atText = (a: At) => `${a.lat.toFixed(5)},${a.lon.toFixed(5)}`;

export function parseNight(raw: Raw, city: City): NightParams {
  const today = chicagoDate(new Date(), city.tz);
  const d = one(raw.date);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= today && d <= addDays(today, DAYS_AHEAD) ? d : today;
  const e = one(raw.e);
  const eat = one(raw.eat);
  const dd = one(raw.do);
  return {
    date,
    e: UUID.test(e) || SAMPLE_ID.test(e) ? e : undefined,
    eat: KEY.test(eat) ? eat : undefined,
    do: /^c:[a-z0-9-]{2,60}$/.test(dd) ? dd : undefined,
    at: parseAt(one(raw.at)),
    ride: one(raw.ride) === "1",
  };
}

/** The builder's address with some parts changed (undefined removes a part). */
export function nightHref(city: CitySlug, p: NightParams, change: Partial<NightParams> = {}, page: "night" | "plan" = "night"): string {
  const g = { ...p, ...change };
  const q = new URLSearchParams();
  q.set("date", g.date);
  if (g.e) q.set("e", g.e);
  if (g.eat) q.set("eat", g.eat);
  if (g.do) q.set("do", g.do);
  if (g.at) q.set("at", atText(g.at));
  if (g.ride) q.set("ride", "1");
  return `/${city}/${page}?${q}`;
}

// ---------------------------------------------------------------- data

const EVENT_COLS = "id,title,start_at,end_at,venue_name,neighborhood,price_min,price_max,is_free,category_group,url,source_name,lat,lon,city";

/** Events that day within `maxMi` of a point, nearest first (only ones not over yet). */
export async function eventsNear(city: City, date: string, at: At, maxMi: number): Promise<(EventRow & { mi: number })[]> {
  const cfg = supabaseConfig();
  if (!cfg) return [];
  const dLat = maxMi / 69, dLon = maxMi / (69 * Math.cos((at.lat * Math.PI) / 180));
  const dayStart = chicagoMidnight(date, city.tz);
  const from = new Date(Math.max(dayStart.getTime(), Date.now())).toISOString();
  const to = chicagoMidnight(addDays(date, 1), city.tz).toISOString();
  const q = new URLSearchParams({
    select: EVENT_COLS,
    city: `eq.${city.slug}`,
    and: `(lat.gte.${at.lat - dLat},lat.lte.${at.lat + dLat},lon.gte.${at.lon - dLon},lon.lte.${at.lon + dLon},start_at.lt.${to})`,
    or: `(end_at.gte.${from},and(end_at.is.null,start_at.gte.${from}))`,
    order: "start_at",
    limit: "300",
  });
  const r = await fetch(`${cfg.url}/rest/v1/upcoming_events?${q}`, {
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` }, cache: "no-store",
  }).catch(() => null);
  if (!r?.ok) return [];
  const rows = (await r.json()) as EventRow[];
  return rows
    .filter((e) => e.lat != null && e.lon != null)
    .map((e) => ({ ...e, mi: miles(at.lat, at.lon, e.lat!, e.lon!) }))
    .filter((e) => e.mi <= maxMi)
    .sort((a, b) => a.mi - b.mi);
}

/** Places (OpenStreetMap restaurants, cafés, bars) by id. */
export async function placesByIds(ids: string[]): Promise<Place[]> {
  const cfg = supabaseConfig();
  const clean = ids.filter((x) => /^(node|way|relation)\/\d{1,15}$/.test(x)).slice(0, 10);
  if (!cfg || !clean.length) return [];
  const q = new URLSearchParams({
    select: "osm_id,name,kind,cuisine,lat,lon,address,website",
    osm_id: `in.(${clean.map((x) => `"${x}"`).join(",")})`,
  });
  const r = await fetch(`${cfg.url}/rest/v1/places?${q}`, {
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` }, next: { revalidate: 3600 },
  }).catch(() => null);
  if (!r?.ok) return [];
  return ((await r.json()) as Omit<Place, "miles">[]).map((p) => ({ ...p, miles: 0 }));
}

export const isEatClassic = (c: Classic) => c.type === "eat" || c.tags.includes("eat");
export const isDoClassic = (c: Classic) => c.type !== "eat";

/** Classics worth suggesting on the plan's date: open and in season that month. */
export const goodOn = (c: Classic, date: string) => goodNow(c, Number(date.slice(5, 7)));

// ---------------------------------------------------------------- the plan

export type StopKind = "event" | "eat" | "do";
export type Stop = {
  kind: StopKind;
  key: string;          // e:<id>, c:<slug>, p:<osm id>
  name: string;
  detail: string;
  lat: number;
  lon: number;
  href: string;         // our page for it, or its website / a map search
  internal: boolean;
  when?: string;        // "7:30 PM" or "around 5:45 PM"
};

/** Order and times: with an evening event, eat first; with a daytime event, eat after. */
export function arrange(event: (Stop & { start?: string; end?: string | null }) | null, eat: Stop | null, doIt: Stop | null, tz: string):
  { stops: Stop[]; eatNote: string | null } {
  if (!event) return { stops: [eat, doIt].filter((s): s is Stop => !!s), eatNote: null };
  if (!event.start || isAllDay(event.start, event.end ?? null, tz)) {
    return { stops: [event, eat, doIt].filter((s): s is Stop => !!s), eatNote: null };
  }
  const start = new Date(event.start);
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(start));
  const ev = { ...event, when: formatTime(event.start, tz) };
  const quarter = (t: number) => new Date(Math.round(t / 900_000) * 900_000).toISOString();
  if (hour >= 16) {
    const t = quarter(start.getTime() - 90 * 60_000);
    const when = `around ${formatTime(t, tz)}`;
    return { stops: [eat && { ...eat, when }, ev, doIt].filter((s): s is Stop => !!s), eatNote: `Eat before, ${when}` };
  }
  const end = event.end ? new Date(event.end).getTime() : start.getTime() + 2 * 3_600_000;
  const when = `around ${formatTime(quarter(end + 15 * 60_000), tz)}`;
  return { stops: [ev, eat && { ...eat, when }, doIt].filter((s): s is Stop => !!s), eatNote: `Eat after, ${when}` };
}

export type Mode = "walking" | "transit" | "driving";
/** Rochester is a driving city; Chicago and New York have transit. */
export const otherMode = (city: CitySlug): Mode => (city === "rochester" ? "driving" : "transit");
export const MODE_LABEL: Record<Mode, string> = { walking: "Walk", transit: "Transit", driving: "Drive" };

const ll = (s: { lat: number; lon: number }) => `${s.lat},${s.lon}`;
export function directionsUrl(from: At, to: At, mode: Mode, via: At[] = []): string {
  const q = new URLSearchParams({ api: "1", origin: ll(from), destination: ll(to), travelmode: mode });
  if (via.length) q.set("waypoints", via.map(ll).join("|"));
  return `https://www.google.com/maps/dir/?${q}`;
}

/** "about 9 min walk", or "1.8 mi, a short ride" past ~20 minutes on foot. */
export function legText(mi: number): string {
  const min = Math.max(1, Math.round((mi / 3) * 60));
  return min <= 20 ? `about ${min} min walk` : `${mi.toFixed(1)} mi, a short ride`;
}

export const dayName = (date: string, today: string) =>
  date === today ? "Tonight" : date === addDays(today, 1) ? "Tomorrow" :
    new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })
      .format(new Date(`${date}T12:00:00Z`));

/** Things the site counts (no personal data): see migration 0020. */
export const TRACK_ACTIONS = [
  "eat_nearby_click", "night_open_event", "night_open_tab", "night_open_classic",
  "pick_event", "pick_eat", "pick_do", "ride_on", "near_me",
  "plan_view", "plan_view_shared", "plan_share", "plan_save",
  "dir_walking", "dir_transit", "dir_driving", "dir_all",
] as const;
export type TrackAction = (typeof TRACK_ACTIONS)[number];
