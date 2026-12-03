import { type EventRow, supabaseConfig } from "./events";
import { chicagoDate } from "./dates";
import { SAMPLE_CLASSICS } from "./sample";

export type Classic = {
  city?: string;
  slug: string; name: string; type: ClassicType; tags: string[]; area: string; community_area: string | null;
  address: string; lat: number; lon: number; since: number | null; why: string; tips: string[];
  website: string | null; ages: "all" | "21+"; months: number[] | null;
  status: "open" | "temporarily_closed" | "closed"; status_note: string | null; status_until: string | null;
  last_checked: string | null;
};

export const CLASSIC_TYPES = {
  eat: "Eat", drink: "Drink", music: "Music", see: "See", architecture: "Architecture",
  outdoors: "Outdoors", neighborhood: "Neighborhoods", experience: "Experiences",
} as const;
export type ClassicType = keyof typeof CLASSIC_TYPES;
export const isClassicType = (t: string | undefined): t is ClassicType => !!t && t in CLASSIC_TYPES;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** All classics still in the file and not closed. Empty list if the table isn't there yet. */
export async function getClassics(city?: string): Promise<Classic[]> {
  const cfg = supabaseConfig();
  if (!cfg) return !city || city === "chicago" ? (SAMPLE_CLASSICS as Classic[]) : [];
  const where = city ? `&city=eq.${encodeURIComponent(city)}` : "";
  const r = await fetch(`${cfg.url}/rest/v1/classics?select=*&in_file=is.true&status=neq.closed&order=name${where}`, {
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
    next: { revalidate: 600 },
  }).catch(() => null);
  if (!r?.ok) return [];
  return r.json();
}

export async function getClassic(slug: string): Promise<Classic | null> {
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) return null;
  return (await getClassics()).find((c) => c.slug === slug) ?? null;
}

/** "Now" in Chicago as a month number (1–12). */
export const chicagoMonth = (d = new Date()) => Number(chicagoDate(d).slice(5, 7));

export function inSeason(c: Classic, month = chicagoMonth()): boolean {
  return !c.months?.length || c.months.includes(month);
}

/** Open, in season and not temporarily closed. */
export function goodNow(c: Classic, month = chicagoMonth()): boolean {
  return c.status === "open" && inSeason(c, month);
}

export function seasonText(c: Classic): string | null {
  if (!c.months?.length) return null;
  const m = c.months;
  return `${MONTHS[m[0] - 1]}–${MONTHS[m[m.length - 1] - 1]}`;
}

/** Stable pseudo-random number for a string (same order every day, on every server). */
function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/**
 * Today's classic, the same for everyone, changing at midnight Chicago time. Walks a fixed
 * shuffled order so nothing repeats until every place has had a turn; skips 21+ places and
 * anything closed or out of season. Every third day it prefers a place whose season is now
 * (the Christkindlmarket in December, beaches in July).
 */
export function spotlight(all: Classic[], dayIso = chicagoDate(new Date())): Classic | null {
  // dayIso is "today" in the city being browsed (the page passes it).
  const eligible = all.filter((c) => c.ages === "all" && goodNow(c, Number(dayIso.slice(5, 7))));
  if (!eligible.length) return null;
  const order = [...all].sort((a, b) => hash(a.slug) - hash(b.slug));
  const day = Math.floor(Date.parse(`${dayIso}T12:00:00Z`) / 86_400_000);
  const seasonal = eligible.filter((c) => c.months?.length);
  if (seasonal.length && day % 3 === 0) return seasonal[(day / 3) % seasonal.length | 0];
  for (let i = 0; i < order.length; i++) {
    const c = order[(day + i) % order.length];
    if (eligible.includes(c)) return c;
  }
  return eligible[0];
}

/** Distance in miles. */
export function miles(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = 3958.8, toRad = Math.PI / 180;
  const dLat = (bLat - aLat) * toRad, dLon = (bLon - aLon) * toRad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * toRad) * Math.cos(bLat * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

export type Near<T> = { item: T; mi: number };

/**
 * Nearest-first with a distance cap: up to `limit` within 0.5 mi; if fewer than `minimum`
 * there, widen to 1 mi (and say so). Nothing beyond 1 mi.
 */
export function nearby<T>(items: T[], at: { lat: number; lon: number }, pos: (t: T) => { lat: number; lon: number } | null,
                          limit: number, minimum = Math.min(3, limit)): { list: Near<T>[]; widened: boolean } {
  const all = items
    .map((item) => { const p = pos(item); return p ? { item, mi: miles(at.lat, at.lon, p.lat, p.lon) } : null; })
    .filter((x): x is Near<T> => !!x && x.mi > 0.005 && x.mi <= 1)
    .sort((a, b) => a.mi - b.mi);
  const close = all.filter((x) => x.mi <= 0.5);
  if (close.length >= minimum) return { list: close.slice(0, limit), widened: false };
  return { list: all.slice(0, limit), widened: all.length > close.length };
}

export const milesText = (mi: number) => (mi < 0.1 ? "next door" : `${mi.toFixed(1)} mi`);

/** Upcoming events at this classic: within ~150 m and sharing a name word with the venue. */
export async function eventsAt(c: Classic): Promise<EventRow[]> {
  const cfg = supabaseConfig();
  if (!cfg) return [];
  const dLat = 0.0014, dLon = 0.0019;
  const q = new URLSearchParams({
    select: "*",
    and: `(lat.gte.${c.lat - dLat},lat.lte.${c.lat + dLat},lon.gte.${c.lon - dLon},lon.lte.${c.lon + dLon})`,
    order: "start_at",
    limit: "60",
  });
  const r = await fetch(`${cfg.url}/rest/v1/upcoming_events?${q}`, {
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` }, cache: "no-store",
  }).catch(() => null);
  if (!r?.ok) return [];
  const rows: EventRow[] = await r.json();
  const words = nameWords(c.name);
  return rows.filter((e) => e.venue_name && nameWords(e.venue_name).some((w) => words.includes(w))).slice(0, 12);
}

const STOP = new Set(["the", "of", "and", "at", "chicago", "center", "house", "museum", "park", "theatre", "theater",
  "club", "bar", "restaurant", "inn", "hall", "original", "s", "co"]);
export function nameWords(name: string): string[] {
  return name.toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));
}

/** Map links: free, no API. */
const CITY_SUFFIX: Record<string, string> = { chicago: ", Chicago, IL", ny: ", New York, NY" };
export const hoursUrl = (c: Classic) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${c.name}, ${c.address}${/,/.test(c.address) ? "" : CITY_SUFFIX[c.city ?? "chicago"] ?? ""}`)}`;
export const directionsUrl = (c: Pick<Classic, "lat" | "lon">) =>
  `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lon}`;

/**
 * Finds the classic an event takes place at: within ~160 m and sharing a name word with the
 * venue (so a bar next door doesn't count). Events without coordinates match only when the
 * venue name contains the classic's whole name.
 */
export function classicMatcher(classics: Classic[]): (e: EventRow) => Classic | null {
  const venues = classics
    .filter((c) => c.type !== "neighborhood")
    .map((c) => ({ c, words: nameWords(c.name), plain: plainName(c.name) }));
  return (e) => {
    if (!e.venue_name) return null;
    const vWords = nameWords(e.venue_name);
    const vPlain = plainName(e.venue_name);
    let best: { c: Classic; mi: number } | null = null;
    for (const v of venues) {
      if (e.lat != null && e.lon != null) {
        const mi = miles(e.lat, e.lon, v.c.lat, v.c.lon);
        if (mi <= 0.1 && v.words.some((w) => vWords.includes(w)) && (!best || mi < best.mi)) best = { c: v.c, mi };
      } else if (v.plain.length >= 6 && vPlain.includes(v.plain)) {
        return v.c;
      }
    }
    return best?.c ?? null;
  };
}

const plainName = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, "").replace(/^the /, "").replace(/[^a-z0-9]+/g, " ").trim();
