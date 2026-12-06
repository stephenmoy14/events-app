/**
 * The cities the site covers. Each has its own address (/chicago, /ny), time zone and look.
 * "live" cities appear in the city picker; others only open by direct link while being built.
 * (Rochester, MN: being built, Dec 2026.)
 */
export type CitySlug = "chicago" | "ny" | "rochester";

export type City = {
  slug: CitySlug;
  name: string;
  tz: string;
  live: boolean;
  center: { lat: number; lon: number };
  /** Subtitle under the big name on the city's home page. */
  tagline: string;
};

export const CITIES: Record<CitySlug, City> = {
  chicago: {
    slug: "chicago", name: "Chicago", tz: "America/Chicago", live: true,
    center: { lat: 41.8781, lon: -87.6298 }, tagline: "for last-minute planners",
  },
  ny: {
    slug: "ny", name: "New York", tz: "America/New_York", live: true,
    center: { lat: 40.7128, lon: -74.006 }, tagline: "for last-minute planners",
  },
  rochester: {
    slug: "rochester", name: "Rochester", tz: "America/Chicago", live: false,
    center: { lat: 44.0225, lon: -92.463 }, tagline: "for last-minute planners",
  },
};

export const DEFAULT_CITY: CitySlug = "chicago";
export const CITY_COOKIE = "city";

export const isCitySlug = (s: string | undefined | null): s is CitySlug => !!s && Object.hasOwn(CITIES, s);
export const cityOf = (s: string | undefined | null): City => CITIES[isCitySlug(s) ? s : DEFAULT_CITY];
export const liveCities = () => Object.values(CITIES).filter((c) => c.live);
/** Time zone for an event or place by its city (rows from before multi-city are Chicago). */
/** "Chicago classic", "New York classic" */
export const classicLabel = (s: string | undefined | null) => `${cityOf(s).name} classic`;

export const tzOf = (s: string | undefined | null) => cityOf(s).tz;
/** A path inside a city: cityPath("ny", "/classics") → "/ny/classics". */
export const cityPath = (slug: CitySlug, path = "") => `/${slug}${path === "/" ? "" : path}`;
