// Neighborhoods per city, for the Where filter and for searching a neighborhood by name.
// Chicago: 77 community areas grouped by side of town, plus everyday names ("Pilsen" finds
// Lower West Side). New York: 262 neighborhood areas grouped by borough (see areas-ny.ts).
import { NY_BOROUGHS } from "./areas-ny";

export const SIDES: { side: string; areas: string[] }[] = [
  { side: "Downtown", areas: ["Loop", "Near North Side", "Near South Side"] },
  {
    side: "North Side",
    areas: [
      "Lake View", "Lincoln Park", "North Center", "Logan Square", "Avondale", "Uptown", "Lincoln Square",
      "Edgewater", "Rogers Park", "West Ridge", "Albany Park", "North Park", "Forest Glen", "Jefferson Park",
      "Norwood Park", "Edison Park", "O'Hare",
    ],
  },
  { side: "Northwest Side", areas: ["Irving Park", "Portage Park", "Dunning", "Montclare", "Belmont Cragin", "Hermosa"] },
  {
    side: "West Side",
    areas: [
      "West Town", "Near West Side", "Humboldt Park", "Lower West Side", "South Lawndale", "North Lawndale",
      "East Garfield Park", "West Garfield Park", "Austin",
    ],
  },
  {
    side: "South Side",
    areas: [
      "Hyde Park", "Kenwood", "Bridgeport", "Armour Square", "Douglas", "Oakland", "Grand Boulevard", "Woodlawn",
      "Washington Park", "South Shore", "Fuller Park", "Greater Grand Crossing", "Chatham", "Avalon Park",
      "South Chicago", "Calumet Heights", "Burnside", "Roseland", "Pullman", "South Deering", "East Side",
      "West Pullman", "Riverdale", "Hegewisch",
    ],
  },
  {
    side: "Southwest Side",
    areas: [
      "McKinley Park", "Brighton Park", "Archer Heights", "Garfield Ridge", "New City", "West Elsdon", "Gage Park",
      "Clearing", "West Lawn", "Chicago Lawn", "West Englewood", "Englewood", "Ashburn", "Auburn Gresham", "Beverly",
      "Washington Heights", "Mount Greenwood", "Morgan Park",
    ],
  },
];

/** Everyday names → community area. */
export const ALSO_KNOWN_AS: Record<string, string[]> = {
  "Near North Side": ["River North", "Streeterville", "Gold Coast", "Magnificent Mile"],
  "Near West Side": ["West Loop", "Fulton Market", "Greektown", "Little Italy"],
  "Near South Side": ["South Loop", "Museum Campus"],
  "Lower West Side": ["Pilsen"],
  "West Town": ["Wicker Park", "Ukrainian Village", "East Village", "Noble Square"],
  "Logan Square": ["Bucktown"],
  "Lake View": ["Lakeview", "Wrigleyville", "Boystown", "Northalsted"],
  "Lincoln Park": ["Old Town", "DePaul"],
  "Edgewater": ["Andersonville"],
  "Armour Square": ["Chinatown"],
  "South Lawndale": ["Little Village"],
  "Uptown": ["Argyle"],
  "North Center": ["Roscoe Village"],
};

/** New York: everyday names that cover areas whose official names don't say so. */
const NY_ALSO: Record<string, string[]> = {
  "Bed-Stuy": ["Bedford-Stuyvesant (East)", "Bedford-Stuyvesant (West)"],
  Williamsburg: ["Williamsburg", "South Williamsburg", "East Williamsburg"],
  Midtown: ["Midtown-Times Square", "East Midtown-Turtle Bay", "Midtown South-Flatiron-Union Square"],
  "Lower Manhattan": ["Financial District-Battery Park City", "Tribeca-Civic Center", "The Battery-Governors Island-Ellis Island-Liberty Island"],
  FiDi: ["Financial District-Battery Park City"],
  "Lincoln Center": ["Upper West Side-Lincoln Square"],
  "Meatpacking District": ["West Village"],
  NoMad: ["Midtown South-Flatiron-Union Square"],
  LIC: ["Long Island City-Hunters Point"],
  Flushing: ["Flushing-Willets Point", "East Flushing", "Murray Hill-Broadway Flushing"],
  "The Rockaways": ["Rockaway Beach-Arverne-Edgemere", "Far Rockaway-Bayswater", "Breezy Point-Belle Harbor-Rockaway Park-Broad Channel"],
  "South Bronx": ["Mott Haven-Port Morris", "Melrose", "Longwood", "Hunts Point"],
  "Ditmas Park": ["Flatbush (West)-Ditmas Park-Parkville"],
  "Prospect Lefferts Gardens": ["Prospect Lefferts Gardens-Wingate"],
  "Little Italy": ["SoHo-Little Italy-Hudson Square"],
  "Hudson Yards": ["Chelsea-Hudson Yards"],
  "Roosevelt Island": ["Upper East Side-Lenox Hill-Roosevelt Island"],
  "Governors Island": ["The Battery-Governors Island-Ellis Island-Liberty Island"],
  "Staten Island Ferry": ["St. George-New Brighton", "The Battery-Governors Island-Ellis Island-Liberty Island"],
};
// Hyphenated names that are one place, not two.
const ONE_PLACE = ["Bedford-Stuyvesant", "Flushing Meadows-Corona Park", "Prince's Bay"];

type Side = { side: string; areas: string[] };
type CityAreas = {
  sides: Side[];
  /** area → everyday names shown next to it */
  hints: Record<string, string[]>;
  /** lowercased name people might type → the areas it means */
  lookup: Map<string, string[]>;
  example: string;
};

function addKey(lookup: Map<string, string[]>, key: string, area: string) {
  const k = key.trim().toLowerCase();
  if (!k) return;
  const list = lookup.get(k) ?? [];
  if (!list.includes(area)) list.push(area);
  lookup.set(k, list);
}

function chicagoAreas(): CityAreas {
  const lookup = new Map<string, string[]>();
  for (const { areas } of SIDES) for (const a of areas) addKey(lookup, a, a);
  for (const [area, names] of Object.entries(ALSO_KNOWN_AS)) for (const n of names) addKey(lookup, n, area);
  return { sides: SIDES, hints: ALSO_KNOWN_AS, lookup, example: "Pilsen" };
}

/** "Carroll Gardens-Cobble Hill-Gowanus-Red Hook" → each place; "Harlem (North)" → also "Harlem". */
export function nyParts(name: string): string[] {
  let s = name;
  const kept: string[] = [];
  ONE_PLACE.forEach((p, i) => { if (s.includes(p)) { s = s.replace(p, `\u0000${i}\u0000`); } });
  const restore = (x: string) => x.replace(/\u0000(\d+)\u0000/g, (_, i) => ONE_PLACE[Number(i)]);
  for (const raw of s.split("-")) {
    const part = restore(raw).trim();
    if (!part) continue;
    kept.push(part);
    const base = part.replace(/\s*\([^)]*\)\s*/g, " ").trim();
    if (base !== part) kept.push(base);
  }
  return kept;
}

function newYorkAreas(): CityAreas {
  const lookup = new Map<string, string[]>();
  const hints: Record<string, string[]> = {};
  for (const { areas } of NY_BOROUGHS) for (const a of areas) {
    addKey(lookup, a, a);
    for (const p of nyParts(a)) addKey(lookup, p, a);
  }
  for (const [name, areas] of Object.entries(NY_ALSO)) for (const a of areas) {
    addKey(lookup, name, a);
    (hints[a] ??= []).push(name);
  }
  return { sides: NY_BOROUGHS, hints, lookup, example: "Williamsburg" };
}

const CACHE: Record<string, CityAreas> = {};
export function cityAreas(city: string = "chicago"): CityAreas | null {
  if (city !== "chicago" && city !== "ny") return null;
  return (CACHE[city] ??= city === "ny" ? newYorkAreas() : chicagoAreas());
}

export type AreaGroup = { side: string; areas: { name: string; aka: string[]; hint: string[] }[] };

/** The neighborhoods that have events right now, grouped by side or borough, in a sensible order. */
export function groupAreas(available: string[], city: string = "chicago"): AreaGroup[] {
  const ca = cityAreas(city);
  const have = new Set(available);
  const placed = new Set<string>();
  const searchable = (a: string) => {
    const keys: string[] = [];
    if (ca) for (const [k, areas] of ca.lookup) if (areas.includes(a)) keys.push(k);
    return keys;
  };
  const groups: AreaGroup[] = (ca?.sides ?? []).map(({ side, areas }) => ({
    side,
    areas: areas
      .filter((a) => have.has(a))
      .map((a) => {
        placed.add(a);
        return { name: a, aka: searchable(a), hint: ca?.hints[a] ?? [] };
      }),
  })).filter((g) => g.areas.length);
  const rest = available.filter((a) => !placed.has(a));
  if (rest.length) groups.push({ side: "Elsewhere", areas: rest.map((a) => ({ name: a, aka: [], hint: [] })) });
  return groups;
}

export function areaExample(city: string = "chicago"): string {
  return cityAreas(city)?.example ?? "";
}

/** If text is a neighborhood's name or everyday name, the areas it means (none if it isn't). */
export function areasFor(text: string, city: string = "chicago"): string[] {
  const t = text.trim().toLowerCase();
  if (!t) return [];
  return cityAreas(city)?.lookup.get(t) ?? [];
}

/** Names that start with what's typed, for search suggestions, with the areas each one means. */
export function areaSuggestions(text: string, city: string = "chicago", max = 6): { label: string; hint?: string }[] {
  const t = text.trim().toLowerCase();
  const ca = cityAreas(city);
  if (!t || !ca) return [];
  // How each name is written (the lookup only keeps lowercase).
  const written = new Map<string, string>();
  for (const { areas } of ca.sides) for (const a of areas) {
    written.set(a.toLowerCase(), a);
    if (city === "ny") for (const p of nyParts(a)) written.set(p.toLowerCase(), p);
  }
  if (city === "ny") for (const k of Object.keys(NY_ALSO)) written.set(k.toLowerCase(), k);
  for (const names of Object.values(city === "chicago" ? ALSO_KNOWN_AS : {})) for (const n of names) written.set(n.toLowerCase(), n);
  const out: { label: string; hint?: string }[] = [];
  for (const [k, areas] of ca.lookup) {
    if (!k.startsWith(t)) continue;
    const label = written.get(k) ?? k;
    const hint = areas.length > 1 ? `${areas.length} areas` : areas[0] !== label ? areas[0] : undefined;
    out.push({ label, hint });
    if (out.length >= max) break;
  }
  return out;
}

/** The regions (sides of town, or boroughs) a city's Where filter offers, in order. */
export function regionNames(city: string = "chicago"): string[] {
  return cityAreas(city)?.sides.map((s) => s.side) ?? [];
}

/** All the neighborhoods in a region ("North Side", "Brooklyn"); none if it isn't one. */
export function regionAreas(region: string, city: string = "chicago"): string[] {
  return cityAreas(city)?.sides.find((s) => s.side === region)?.areas ?? [];
}

/** If text names a region ("north side", "Brooklyn"), that region as written. */
export function regionFor(text: string, city: string = "chicago"): string | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  return regionNames(city).find((r) => r.toLowerCase() === t) ?? null;
}
