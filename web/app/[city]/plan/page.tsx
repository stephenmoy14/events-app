import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Flag } from "@/app/flag";
import { cityOf, isCitySlug } from "@/lib/cities";
import { dayName, nightHref, otherMode, parseNight } from "@/lib/night";
import { loadNight, planTitle } from "@/lib/night-load";
import { SITE_URL } from "@/lib/site";
import { currentUser } from "@/lib/supabase";
import { getMyGroups } from "@/lib/groups";
import { NightMap, type Pin } from "../../night-map";
import { pinOf, PlanStops } from "../../plan-stops";
import { RememberCity } from "../../remember-city";
import { ShareLink } from "../../share-link";
import { Track } from "../../track";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ city: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { city: slug } = await params;
  if (!isCitySlug(slug)) return {};
  const city = cityOf(slug);
  const n = await loadNight(city, parseNight(await searchParams, city));
  const title = n.stops.length ? n.stops.map((s) => s.name).join(" → ") : "A night out";
  const description = `${dayName(n.date, n.today, n.part)} in ${city.name}: ${n.stops.map((s) => s.name).join(", ") || "an event, a place to eat and one more thing"}.`;
  return {
    title: `${title} | ${city.name}, ${city.tagline}`,
    description,
    openGraph: { title, description, url: `${SITE_URL}${nightHref(city.slug, n.p, {}, "plan")}`, siteName: `${city.name}, ${city.tagline}`, type: "website" },
    robots: { index: false, follow: true },
  };
}

/** A plan to share: the stops in order on a map, times, directions, and ways to keep it. */
export default async function PlanPage({ params, searchParams }: Props) {
  const { city: slug } = await params;
  if (!isCitySlug(slug)) notFound();
  const city = cityOf(slug);
  const sp = await searchParams;
  const [n, { user }, { groups }] = await Promise.all([loadNight(city, parseNight(sp, city)), currentUser(), getMyGroups()]);
  const shared = sp.s === "1";
  const justSaved = sp.added === "1";
  const here = nightHref(city.slug, n.p, {}, "plan");
  const day = dayName(n.date, n.today, n.part);
  const title = planTitle(n, day);
  const pins: Pin[] = n.stops.map((st, i) => ({ id: pinOf(st), kind: st.kind, lat: st.lat, lon: st.lon, name: st.name, detail: st.detail, n: i + 1 }));
  const center = n.stops.length
    ? { lat: n.stops.reduce((a, s) => a + s.lat, 0) / n.stops.length, lon: n.stops.reduce((a, s) => a + s.lon, 0) / n.stops.length }
    : n.anchor ?? city.center;

  return (
    <div className={`shell narrow city-${city.slug}`}>
      <RememberCity slug={city.slug} />
      {shared ? <Track action="plan_view_shared" city={city.slug} /> : null}
      <header className="masthead">
        <h1 className="page-title">{["Tonight", "Today", "Tomorrow"].includes(day) ? `${day}’s plan` : `Plan for ${day}`}</h1>
        <Flag city={city.slug} />
        <p className="summary">A {n.part === "e" ? "night" : n.part === "a" ? "day" : "morning"} out in {city.name}{n.stops.length ? `, ${n.stops.length} stops` : ""}.</p>
        {justSaved ? <p className="notice">Added. Find it under Groups.</p> : null}
      </header>
      <main className="night">
        {!n.stops.length ? (
          <div className="empty">
            <h2>This plan is empty</h2>
            <p>Its event may have ended. You can start a new one.</p>
            <Link href={`/${city.slug}/night`}>Plan an outing</Link>
          </div>
        ) : (
          <>
            {n.stops.length > 1 ? (
              <NightMap pins={pins} center={center} walkMi={null} route={n.stops} label={`Map of the plan for ${day}`} />
            ) : null}
            <PlanStops stops={n.stops} mode={otherMode(city.slug)} />
            <div className="list-actions">
              <span data-track="plan_share"><ShareLink path={`${here}&s=1`} title={title} label="Share plan" className="button share-plan" /></span>
              {user ? (
                <form method="post" action="/api/lists" className="plan-add">
                  <input type="hidden" name="action" value="add_plan" />
                  <input type="hidden" name="city" value={city.slug} />
                  <input type="hidden" name="query" value={here.split("?")[1] ?? ""} />
                  <input type="hidden" name="title" value={title} />
                  <input type="hidden" name="back" value={here} />
                  <label htmlFor="plan-group" className="visually-hidden">Add to</label>
                  <select id="plan-group" name="list_id" defaultValue="me">
                    <option value="me">Just me</option>
                    {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                  <button type="submit" className="link-button" data-track="plan_save">Add to group</button>
                </form>
              ) : (
                <a className="link-button" href={`/login?next=${encodeURIComponent(here)}`}>Sign in to keep it</a>
              )}
              <Link className="link-button quiet" href={nightHref(city.slug, n.p)}>Change the plan</Link>
            </div>
            <p className="field-note">Check hours before you go; places can change.</p>
          </>
        )}
      </main>
    </div>
  );
}
