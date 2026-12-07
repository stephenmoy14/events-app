import { type City, classicLabel } from "./cities";
import { chicagoDate, formatTime, isAllDay } from "./dates";
import { type EventRow, getEventsByIds } from "./events";
import { type Classic, classicMatcher, CLASSIC_TYPES, getClassics, miles, nameWords } from "./classics";
import { kindText, mapsSearchUrl, type Place, placesNear } from "./places";
import {
  arrange, type At, eventsNear, goodOn, isDoClassic, isEatClassic, type NightParams, nightHref, placesByIds,
  RIDE_MI, type Stop, type StopKind, WALK_MI, WALK_WIDE_MI,
} from "./night";

/** One suggestion in a slot's list (and a pin on the map). */
export type Row = {
  key: string;          // what goes in the address: event id, c:<slug>, p:<osm id>
  pin: string;          // map pin id
  kind: StopKind;
  name: string;
  detail: string;
  mi: number;
  lat: number;
  lon: number;
  href: string;         // more about it
  internal: boolean;
  classic: boolean;
  add: string;          // link that puts it in the plan
};

export type Slot = { walk: Row[]; ride: Row[]; widened: boolean };

export type Night = {
  p: NightParams;
  date: string;
  today: string;
  event: EventRow | null;
  venue: Classic | null;           // the classic the event is at, if any
  anchor: At | null;               // distances are from here: the event, else the pin
  eat: Stop | null;
  doIt: Stop | null;
  eventStop: Stop | null;
  stops: Stop[];                   // in order
  eatNote: string | null;
  classics: Classic[];             // the city's, all of them
};

const placeHref = (p: Pick<Place, "name" | "address" | "website">, city: City) =>
  p.website || mapsSearchUrl(`${p.name}${p.address ? `, ${p.address}` : ""}, ${city.name}`);

const eventDetail = (e: EventRow, tz: string) =>
  [isAllDay(e.start_at, e.end_at, tz) ? "All day" : formatTime(e.start_at, tz), e.venue_name].filter(Boolean).join(" · ");

const classicDetail = (c: Classic) =>
  c.type === "drink" ? "Bar · 21+" : `${CLASSIC_TYPES[c.type]} · ${classicLabel(c.city)}${c.ages === "21+" ? " · 21+" : ""}`;

/** Everything the plan has chosen, in order, with times. */
export async function loadNight(city: City, p: NightParams): Promise<Night> {
  const today = chicagoDate(new Date(), city.tz);
  const [classics, [found], places] = await Promise.all([
    getClassics(city.slug),
    p.e ? getEventsByIds([p.e]).catch(() => [] as EventRow[]) : Promise.resolve([] as EventRow[]),
    p.eat?.startsWith("p:") ? placesByIds([p.eat.slice(2)]) : Promise.resolve([] as Place[]),
  ]);
  const event = found && (found.city ?? "chicago") === city.slug ? found : null;
  const eventDay = event ? chicagoDate(new Date(event.start_at), city.tz) : null;
  const date = eventDay ? (eventDay < today ? today : eventDay) : p.date;
  const venue = event ? classicMatcher(classics)(event) : null;
  const eventAt = event && event.lat != null && event.lon != null ? { lat: event.lat, lon: event.lon } : venue;
  const anchor: At | null = eventAt ? { lat: eventAt.lat, lon: eventAt.lon } : p.at ?? null;

  const bySlug = (key?: string) => (key?.startsWith("c:") ? classics.find((c) => c.slug === key.slice(2)) ?? null : null);
  const classicStop = (c: Classic, kind: StopKind): Stop => ({
    kind, key: `c:${c.slug}`, name: c.name, detail: `${classicDetail(c)} · ${c.area}`, lat: c.lat, lon: c.lon,
    href: `/c/${c.slug}`, internal: true,
  });

  let eat: Stop | null = null;
  const eatClassic = bySlug(p.eat);
  if (eatClassic) eat = classicStop(eatClassic, "eat");
  else if (places[0]) {
    const pl = places[0];
    eat = { kind: "eat", key: `p:${pl.osm_id}`, name: pl.name, detail: kindText(pl) || "Place to eat", lat: pl.lat, lon: pl.lon, href: placeHref(pl, city), internal: false };
  }
  const doClassic = bySlug(p.do);
  const doIt = doClassic ? classicStop(doClassic, "do") : null;

  const eventStop = event && eventAt ? {
    kind: "event" as const, key: event.id, name: event.title, detail: event.venue_name ?? "", lat: eventAt.lat, lon: eventAt.lon,
    href: `/e/${event.id}`, internal: true, start: event.start_at, end: event.end_at,
  } : null;
  const { stops, eatNote } = arrange(eventStop, eat, doIt, city.tz);
  return { p: { ...p, date }, date, today, event, venue, anchor, eat, doIt, eventStop, stops, eatNote, classics };
}

/** Nearest first, split into walking distance (0.5 mi, widened to 1 mi when thin) and a short ride. */
function split(rows: Row[], ride: boolean): Slot {
  const close = rows.filter((r) => r.mi <= WALK_MI);
  const widened = close.length < 3;
  const cut = widened ? WALK_WIDE_MI : WALK_MI;
  const walk = rows.filter((r) => r.mi <= cut).slice(0, 10);
  const far = ride ? rows.filter((r) => r.mi > cut && r.mi <= RIDE_MI).slice(0, 3) : [];
  return { walk, ride: far, widened: widened && walk.some((r) => r.mi > WALK_MI) };
}

/** Suggestions for the empty slots, around the anchor. */
export async function suggestions(city: City, n: Night): Promise<{ events: Slot | null; eat: Slot | null; doIt: Slot | null }> {
  const { anchor, p } = n;
  if (!anchor) return { events: null, eat: null, doIt: null };
  const maxMi = p.ride ? RIDE_MI : WALK_WIDE_MI;
  const chosen = new Set([n.eat?.key, n.doIt?.key, n.venue ? `c:${n.venue.slug}` : undefined].filter(Boolean));
  const mi = (s: At) => miles(anchor.lat, anchor.lon, s.lat, s.lon);
  const good = n.classics.filter((c) => goodOn(c, n.date) && !chosen.has(`c:${c.slug}`));

  const [events, places] = await Promise.all([
    n.event ? Promise.resolve([]) : eventsNear(city, n.date, anchor, maxMi),
    n.eat ? Promise.resolve([] as Place[]) : placesNear(anchor.lat, anchor.lon, maxMi, 100),
  ]);

  const eventRows: Row[] = events.map((e) => ({
    key: e.id, pin: `e:${e.id}`, kind: "event", name: e.title, detail: eventDetail(e, city.tz), mi: e.mi,
    lat: e.lat!, lon: e.lon!, href: `/e/${e.id}`, internal: true, classic: false,
    add: nightHref(city.slug, n.p, { e: e.id, at: n.p.at ?? anchor }),
  }));

  const classicRow = (c: Classic, kind: StopKind): Row => ({
    key: `c:${c.slug}`, pin: `c:${c.slug}`, kind, name: c.name, detail: classicDetail(c), mi: mi(c), lat: c.lat, lon: c.lon,
    href: `/c/${c.slug}`, internal: true, classic: true,
    add: nightHref(city.slug, n.p, kind === "eat" ? { eat: `c:${c.slug}` } : { do: `c:${c.slug}` }),
  });
  const eatClassics = good.filter(isEatClassic).map((c) => classicRow(c, "eat")).filter((r) => r.mi <= maxMi && r.mi > 0.003);
  const isClassic = (pl: Place) => eatClassics.some((r) => Math.abs(r.lat - pl.lat) < 0.0015 && Math.abs(r.lon - pl.lon) < 0.002 &&
    nameWords(r.name).some((w) => nameWords(pl.name).includes(w)));
  const placeRows: Row[] = places.filter((pl) => !isClassic(pl) && pl.miles > 0.003).map((pl) => ({
    key: `p:${pl.osm_id}`, pin: `p:${pl.osm_id}`, kind: "eat", name: pl.name, detail: kindText(pl), mi: pl.miles,
    lat: pl.lat, lon: pl.lon, href: placeHref(pl, city), internal: false, classic: false,
    add: nightHref(city.slug, n.p, { eat: `p:${pl.osm_id}` }),
  }));
  // Classics first, then nearest (same as Eat nearby on event pages).
  const eatRows = [...eatClassics, ...placeRows].sort((a, b) => Number(b.classic) - Number(a.classic) || a.mi - b.mi);
  const doRows = good.filter(isDoClassic).map((c) => classicRow(c, "do")).filter((r) => r.mi <= maxMi && r.mi > 0.003)
    .sort((a, b) => a.mi - b.mi);

  return {
    events: n.event ? null : split(eventRows, p.ride),
    eat: n.eat ? null : split(eatRows, p.ride),
    doIt: n.doIt ? null : split(doRows, p.ride),
  };
}

/** Plan title: "Night out · Fri, Dec 12 · Green Mill → Margie's Candies". */
export function planTitle(n: Night, dayLabel: string): string {
  const names = n.stops.map((s) => s.name).join(" → ");
  return ["Night out", dayLabel, names].filter(Boolean).join(" · ").slice(0, 200);
}
