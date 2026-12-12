import { supabaseConfig } from "./events";

export type Place = {
  osm_id: string; name: string; kind: string; cuisine: string | null; lat: number; lon: number;
  address: string | null; website: string | null; miles: number;
  opening_hours?: string | null; // OpenStreetMap's format; from migration 0023
};

const KIND: Record<string, string> = {
  restaurant: "Restaurant", cafe: "Café", bar: "Bar", pub: "Bar", ice_cream: "Ice cream",
  fast_food: "Quick bite", biergarten: "Beer garden",
};
export const kindText = (p: Pick<Place, "kind" | "cuisine">) =>
  [p.cuisine, KIND[p.kind] ?? p.kind].filter(Boolean).join(" · ");

/** Restaurants, cafés and bars within `withinMi` (a mile by default), nearest first (OpenStreetMap data). */
export async function placesNear(lat: number, lon: number, withinMi = 1, limit = 60): Promise<Place[]> {
  const cfg = supabaseConfig();
  if (!cfg) return [];
  const r = await fetch(`${cfg.url}/rest/v1/rpc/places_near`, {
    method: "POST",
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_lat: lat, p_lon: lon, p_miles: withinMi, p_limit: limit }),
    next: { revalidate: 3600 },
  }).catch(() => null);
  if (!r?.ok) return [];
  return r.json();
}

export const mapsSearchUrl = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

/**
 * Google Maps searching for restaurants around a point. "restaurants near 41.9,-87.6" as a text
 * query isn't reliable (Maps often searches near you, or just drops a pin), so this centers the
 * map on the point and searches there; it works in the browser and opens the Maps app on phones.
 */
export const restaurantsNearUrl = (lat: number, lon: number) =>
  `https://www.google.com/maps/search/restaurants/@${lat.toFixed(5)},${lon.toFixed(5)},16z`;
