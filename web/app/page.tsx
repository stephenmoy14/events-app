import type { Metadata } from "next";
import Link from "next/link";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { CITIES, CITY_COOKIE, type City, isCitySlug, liveCities } from "@/lib/cities";
import { miles } from "@/lib/classics";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Pick a city | for last-minute planners",
  description: "What's on in the next 60 days, for last-minute planners. Pick a city.",
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * The plain address. Old links with filters (/?when=week…) were Chicago's, so they go there.
 * Returning visitors go to the city they used last; everyone else picks one. Nobody is
 * sent somewhere by location; the closest city is only marked.
 */
export default async function PickCity({ searchParams }: Props) {
  const raw = await searchParams;
  const pick = raw.pick === "1";
  const legacy = Object.keys(raw).filter((k) => k !== "pick");
  if (legacy.length) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(raw)) for (const x of Array.isArray(v) ? v : [v]) if (x && k !== "pick") q.append(k, x);
    redirect(`/chicago?${q}`);
  }
  const last = (await cookies()).get(CITY_COOKIE)?.value;
  if (!pick && isCitySlug(last) && CITIES[last].live) redirect(`/${last}`);
  // While only one city is open there is nothing to choose; the picker appears once a second one goes live.
  const open = liveCities();
  if (!pick && open.length === 1) redirect(`/${open[0].slug}`);

  // Rough location from the visitor's network (no permission prompt), only to mark the closest city.
  const h = await headers();
  const lat = Number(h.get("x-vercel-ip-latitude")), lon = Number(h.get("x-vercel-ip-longitude"));
  const cities = Object.values(CITIES);
  const live = cities.filter((c) => c.live);
  const closest = Number.isFinite(lat) && Number.isFinite(lon) && h.get("x-vercel-ip-latitude")
    ? [...live].sort((a, b) => miles(lat, lon, a.center.lat, a.center.lon) - miles(lat, lon, b.center.lat, b.center.lon))[0]?.slug
    : undefined;

  return (
    <div className="shell narrow picker">
      <header className="masthead">
        <h1 className="page-title">Pick a city</h1>
        <p className="summary">Concerts, shows, markets, library programs and more in the next 60 days, for last-minute planners.</p>
      </header>
      <main>
        <ul className="city-cards">
          {cities.map((c) => <CityCard key={c.slug} c={c} closest={c.slug === closest && live.length > 1} />)}
        </ul>
        <p className="field-note">We’ll remember your choice. Switch any time from the top bar.</p>
      </main>
    </div>
  );
}

function CityCard({ c, closest }: { c: City; closest: boolean }) {
  const inner = (
    <>
      <span className={`cc-flag flag-${c.slug}`} aria-hidden="true" />
      <span className="city-card-name">{c.name}</span>
      <span className="city-card-note">{c.live ? (closest ? "Closest to you" : "What’s on") : "Coming soon"}</span>
    </>
  );
  return (
    <li>
      {c.live ? (
        <Link href={`/${c.slug}`} className="city-card">{inner}</Link>
      ) : (
        <span className="city-card soon" aria-disabled="true">{inner}</span>
      )}
    </li>
  );
}
