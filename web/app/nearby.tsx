import Link from "next/link";
import { classicLabel, cityOf } from "@/lib/cities";
import { type Classic, goodNow, milesText, nameWords, nearby } from "@/lib/classics";
import { kindText, mapsSearchUrl, restaurantsNearUrl, type Place, placesNear } from "@/lib/places";
import { ClassicCard } from "./classic-card";

type At = { lat: number; lon: number };

/** Up to 3 classics near a spot (0.5 mi, widening to 1 mi); hidden if none. */
export function ClassicsNearby({ at, classics, skip }: { at: At; classics: Classic[]; skip?: string }) {
  const near = nearby<Classic>(classics.filter((c) => c.slug !== skip && goodNow(c)), at, (c) => c, 3);
  if (!near.list.length) return null;
  return (
    <section className="classic-section">
      <h2>Classics nearby</h2>
      {near.widened ? <p className="field-note">Few within walking distance; these are up to a mile away.</p> : null}
      <ul className="classic-list">
        {near.list.map(({ item, mi }) => <ClassicCard key={item.slug} c={item} distance={milesText(mi)} />)}
      </ul>
    </section>
  );
}

type Row = { key: string; name: string; detail: string; mi: number; href: string; classic?: string };

/**
 * Restaurants, cafés and bars near a spot, nearest first: the nearest 6 within half a mile
 * (more behind "Show more", up to 15); widens to a mile when fewer than 3 are that close;
 * a Google Maps link when nothing is within a mile. Classic restaurants and bars come first.
 */
export async function EatNearby({ at, classics, skip, label, city = "chicago" }: { at: At; classics: Classic[]; skip?: string; label: string; city?: string }) {
  const places = await placesNear(at.lat, at.lon);
  const eats = nearby<Classic>(
    classics.filter((c) => (c.type === "eat" || c.type === "drink" || c.tags.includes("eat")) && c.slug !== skip && goodNow(c)),
    at, (c) => c, 15, 1,
  ).list;
  const classicRows: Row[] = eats.map(({ item, mi }) => ({
    key: item.slug, name: item.name, detail: item.type === "drink" ? "Bar · 21+" : classicLabel(item.city), mi,
    href: `/c/${item.slug}`, classic: item.slug,
  }));
  const isClassic = (p: Place) =>
    eats.some(({ item }) => Math.abs(item.lat - p.lat) < 0.0015 && Math.abs(item.lon - p.lon) < 0.002 &&
      nameWords(item.name).some((w) => nameWords(p.name).includes(w)));
  const placeRows: Row[] = places.filter((p) => p.miles > 0.003 && !isClassic(p)).map((p) => ({
    key: p.osm_id, name: p.name, detail: kindText(p), mi: p.miles,
    href: p.website || mapsSearchUrl(`${p.name}${p.address ? `, ${p.address}` : ""}, ${cityOf(city).name}`),
  }));
  const all = [...classicRows, ...placeRows].sort((a, b) => Number(!!b.classic) - Number(!!a.classic) || a.mi - b.mi);
  const close = all.filter((r) => r.mi <= 0.5);
  const widened = close.length < 3;
  const pool = (widened ? all : close).slice(0, 15);
  const first = pool.slice(0, 6), more = pool.slice(6);
  const find = restaurantsNearUrl(at.lat, at.lon);

  return (
    <section className="classic-section eat-nearby" data-city={city}>
      <h2>Eat nearby</h2>
      {!pool.length ? (
        <p>No restaurants within a mile of {label}. <a href={find} target="_blank" rel="noopener">Find food near here</a>.</p>
      ) : (
        <>
          {widened && pool[0].mi > 0.5 ? (
            <p className="field-note">Few spots within walking distance. Nearest are {pool[0].mi.toFixed(1)} mi away.</p>
          ) : null}
          <ul className="eat-list">{first.map((r) => <EatRow key={r.key} r={r} />)}</ul>
          {more.length ? (
            <details className="eat-more">
              <summary>Show {more.length} more</summary>
              <ul className="eat-list">{more.map((r) => <EatRow key={r.key} r={r} />)}</ul>
            </details>
          ) : null}
          <p className="field-note osm-credit">
            Nearby places, not reviews. Data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>.
          </p>
        </>
      )}
    </section>
  );
}

function EatRow({ r }: { r: Row }) {
  const external = !r.classic;
  return (
    <li>
      {r.classic ? (
        <Link href={r.href} className="eat-name" data-track="eat_nearby_click"><span className="eat-star" aria-hidden="true">★</span> {r.name}</Link>
      ) : (
        <a href={r.href} className="eat-name" target={external ? "_blank" : undefined} rel="noopener" data-track="eat_nearby_click">{r.name}</a>
      )}
      <span className="eat-detail">{r.detail}</span>
      <span className="eat-mi">{milesText(r.mi)}</span>
    </li>
  );
}
