import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Flag } from "@/app/flag";
import { cityOf, isCitySlug } from "@/lib/cities";
import { dayName, nightHref, otherMode, parseNight, planQuery } from "@/lib/night";
import { loadNight, planTitle } from "@/lib/night-load";
import { SITE_URL } from "@/lib/site";
import { currentUser } from "@/lib/supabase";
import { getMyGroups, myGroupId } from "@/lib/groups";
import { AutoPost } from "../../auto-post";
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
  const [n, { supabase, user }, { groups }] = await Promise.all([loadNight(city, parseNight(sp, city)), currentUser(), getMyGroups()]);
  const shared = sp.s === "1";
  const justSaved = sp.saved === "1";
  const q = planQuery(city.slug, n.p);
  const here = `/${city.slug}/plan?${q}`;
  // Where this plan is kept: Just me and any of your groups.
  const meId = supabase && user ? await myGroupId(supabase) : null;
  const copies = supabase && user
    ? ((await supabase.from("list_items").select("id,list_id").eq("kind", "plan").eq("city", city.slug).eq("plan_query", q)).data ?? [])
    : [];
  const inList = new Set(copies.map((c) => c.list_id as string));
  const editItem = (copies.find((c) => c.list_id === meId) ?? copies[0])?.id as string | undefined;
  const keepAfterSignIn = sp.keep === "1" && !!user && !!meId && !inList.has(meId);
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
        {justSaved ? <p className="notice">Saved to Just me. Share it, or add it to a group below.</p> : null}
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
              <Link className="link-button quiet" href={nightHref(city.slug, { ...n.p, item: editItem })}>Change the plan</Link>
            </div>
            {user && meId ? (
              <section className="plan-keep" aria-labelledby="keep-h">
                <h2 id="keep-h">Keep it in</h2>
                <ul className="keep-chips">
                  {[{ id: meId, name: "Just me" }, ...groups.map((g) => ({ id: g.id, name: g.name }))].map((g) => {
                    const on = inList.has(g.id);
                    return (
                      <li key={g.id}>
                        <form method="post" action="/api/lists">
                          <input type="hidden" name="action" value="toggle_plan" />
                          <input type="hidden" name="list_id" value={g.id === meId ? "me" : g.id} />
                          <input type="hidden" name="city" value={city.slug} />
                          <input type="hidden" name="query" value={q} />
                          <input type="hidden" name="title" value={title} />
                          <input type="hidden" name="on" value={on ? "0" : "1"} />
                          <button type="submit" className={on ? "g-toggle on" : "g-toggle"} aria-pressed={on} data-track={on ? undefined : "plan_save"}>
                            {on ? "✓ " : "+ "}{g.name}
                          </button>
                        </form>
                      </li>
                    );
                  })}
                </ul>
                {!groups.length ? <p className="field-note"><Link href="/groups">Make a group</Link> to share plans with the people you go with.</p> : null}
              </section>
            ) : !user ? (
              <p className="field-note">
                Anyone with the link can see this plan. <a href={`/login?next=${encodeURIComponent(`${here}&keep=1`)}`}>Sign in</a> to keep it and add it to your groups.
              </p>
            ) : null}
            {keepAfterSignIn ? (
              <>
                <form id="keep-form" method="post" action="/api/lists" hidden>
                  <input type="hidden" name="action" value="save_plan" />
                  <input type="hidden" name="city" value={city.slug} />
                  <input type="hidden" name="query" value={q} />
                  <input type="hidden" name="title" value={title} />
                </form>
                <AutoPost formId="keep-form" />
              </>
            ) : null}
            <p className="field-note">Check hours before you go; places can change.</p>
          </>
        )}
      </main>
    </div>
  );
}
