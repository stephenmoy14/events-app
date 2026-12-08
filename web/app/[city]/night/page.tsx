import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Flag } from "@/app/flag";
import { cityOf, isCitySlug } from "@/lib/cities";
import { addDays } from "@/lib/dates";
import { milesText } from "@/lib/classics";
import {
  dayName, MEAL, nextRadius, nightHref, planQuery, otherMode, PART_LABEL, PART_TITLE, type Part, parseNight, RADII, radiusLabel, type Stop,
  WALK_MI, WALK_WIDE_MI,
} from "@/lib/night";
import { loadNight, planTitle, type Row, type Slot, suggestions } from "@/lib/night-load";
import { currentUser } from "@/lib/supabase";
import { type Classic, CLASSIC_TYPES, type ClassicType } from "@/lib/classics";
import { goodOn } from "@/lib/night";
import { AutoSubmit } from "../../auto-submit";
import { NearMe, RadiusSlider } from "../../night-bits";
import { NightMap, type Pin } from "../../night-map";
import { pinOf, PlanStops } from "../../plan-stops";
import { RememberCity } from "../../remember-city";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ city: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city: slug } = await params;
  if (!isCitySlug(slug)) return {};
  const city = cityOf(slug);
  return {
    title: `Plan an outing | ${city.name}, ${city.tagline}`,
    description: `Plan a morning, day or night out in ${city.name}: an event, a place to eat and one more thing to do, all close together.`,
  };
}

/**
 * Make it a morning / day / night (named by the time of day): pick an event (optional), a place to eat and one more thing, all within
 * walking distance (or a short ride). Every choice is a plain link, so it works without
 * JavaScript; the map is an extra.
 */
export default async function NightPage({ params, searchParams }: Props) {
  const { city: slug } = await params;
  if (!isCitySlug(slug)) notFound();
  const city = cityOf(slug);
  const sp = await searchParams;
  const base = parseNight(sp, city);

  // "Start from a place you like" (a form): turn it into a normal plan address.
  const start = typeof sp.start === "string" ? sp.start : "";
  if (start.startsWith("c:")) {
    const n0 = await loadNight(city, base);
    const c = n0.classics.find((x) => x.slug === start.slice(2));
    if (c) {
      const eatType = c.type === "eat" || c.tags.includes("eat");
      redirect(nightHref(city.slug, base, { at: { lat: c.lat, lon: c.lon }, ...(eatType ? { eat: start } : { do: start }) }));
    }
  }

  const [n, { user }] = await Promise.all([loadNight(city, base), currentUser()]);
  const signedIn = !!user;
  const p = n.p;
  const s = await suggestions(city, n);
  const here = nightHref(city.slug, p);
  const mode = otherMode(city.slug);
  const dn = dayName(n.date, n.today, n.part);
  const onDay = ["Tonight", "Today", "Tomorrow"].includes(dn) ? dn.toLowerCase() : `on ${dn}`;
  const pick = (k: Stop["kind"]) => n.stops.find((st) => st.kind === k) ?? null;
  const pinHref = `${nightHref(city.slug, p, { at: undefined })}&at=__AT__`;
  const word = n.part === "e" ? "night" : n.part === "a" ? "day" : "morning";
  const parts: Part[] = ["m", "a", "e"];
  // Distance slider: its stops, and the plan's other settings for the no-JavaScript form.
  const radiusIdx = Math.max(0, RADII.findIndex((x) => x.mi === p.r));
  const others = [...new URLSearchParams(nightHref(city.slug, p, { r: WALK_MI }).split("?")[1])];
  const widened = p.r === WALK_MI && [s.events, s.eat, s.doIt].some((x) => x?.widened);
  const wider = nextRadius(p.r);
  const widerLink = wider ? { href: nightHref(city.slug, p, { r: wider }), label: radiusLabel(wider).toLowerCase() } : null;

  // Map pins: the start (no event), every suggestion, and the chosen stops numbered.
  const pins: Pin[] = [];
  if (n.anchor && !n.event) pins.push({ id: "start", kind: "start", lat: n.anchor.lat, lon: n.anchor.lon, name: "Your starting point" });
  for (const slot of [s.events, s.eat, s.doIt]) {
    for (const r of [...(slot?.walk ?? []), ...(slot?.ride ?? [])]) {
      pins.push({ id: r.pin, kind: r.kind, lat: r.lat, lon: r.lon, name: r.name, detail: `${r.detail} · ${milesText(r.mi)}`, add: r.add });
    }
  }
  n.stops.forEach((st, i) => pins.push({ id: pinOf(st), kind: st.kind, lat: st.lat, lon: st.lon, name: st.name, detail: st.detail, n: i + 1 }));

  // "Start from a place you like": open that day, suited to the time (no bars in the morning),
  // grouped by kind and sorted by name so the list is easy to scan.
  const startGroups: [ClassicType, Classic[]][] = (Object.keys(CLASSIC_TYPES) as ClassicType[])
    .map((type): [ClassicType, Classic[]] => [type, n.classics
      .filter((c) => c.type === type && goodOn(c, n.date) && !(type === "drink" && n.part !== "e"))
      .sort((a, b) => a.name.localeCompare(b.name))])
    .filter(([, list]) => list.length > 0);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(n.today, i));

  return (
    <div className={`shell narrow city-${city.slug}`}>
      <RememberCity slug={city.slug} />
      <header className="masthead">
        <h1 className="page-title">{PART_TITLE[n.part]}</h1>
        <Flag city={city.slug} />
        <p className="summary">An event, a place to eat and one more thing to do, close together.</p>
      </header>

      <main className="night">
        <section className="night-when" aria-label="When">
          {n.event ? (
            <p className="field-note night-date">{dn}, the day of your event.</p>
          ) : (
            <nav className="pills wrap" aria-label="Pick a night">
              {dates.map((d) => (
                <Link key={d} className={d === n.date ? "pill-link on" : "pill-link"} href={nightHref(city.slug, p, { date: d })} scroll={false}>
                  {dayName(d, n.today, n.part)}
                </Link>
              ))}
            </nav>
          )}
          {!n.partFromEvent ? (
            <nav className="pills part-pills" aria-label="Time of day">
              {parts.map((t) => (
                <Link key={t} className={t === n.part ? "pill-link on" : "pill-link"} href={nightHref(city.slug, p, { t })} scroll={false}
                  aria-current={t === n.part ? "true" : undefined}>
                  {PART_LABEL[t]}
                </Link>
              ))}
            </nav>
          ) : null}
        </section>

        {!n.anchor ? (
          <section className="night-start">
            <h2>Where do you want to be?</h2>
            <p>Drop a pin and we’ll find what’s on, places to eat and things to do within walking distance.</p>
            <div className="night-start-row">
              <NearMe href={pinHref} city={city.slug} />
              <Link href={`/${city.slug}`} className="link-button">Or browse events first</Link>
            </div>
            <NightMap
              pins={[]}
              center={city.center}
              zoom={12}
              moveHref={pinHref}
              label={`Map of ${city.name}: tap to choose where to start`}
            />
            <form id="start-form" method="get" action={`/${city.slug}/night`} className="night-start-form">
              <input type="hidden" name="date" value={p.date} />
              <label htmlFor="start">Or start from a place you like</label>
              <select id="start" name="start" defaultValue="">
                <option value="" disabled>Choose a {city.name} classic…</option>
                {startGroups.map(([type, list]) => (
                  <optgroup key={type} label={CLASSIC_TYPES[type]}>
                    {list.map((c) => <option key={c.slug} value={`c:${c.slug}`}>{c.name}</option>)}
                  </optgroup>
                ))}
              </select>
              <noscript><button type="submit" className="button">Start here</button></noscript>
            </form>
            <AutoSubmit formId="start-form" />
          </section>
        ) : (
          <>
            <div className="night-tools">
              {!n.event ? (
                <Link className="link-button quiet" href={nightHref(city.slug, p, { at: undefined })} scroll={false}>Change starting point</Link>
              ) : null}
            </div>
            <RadiusSlider
              index={radiusIdx}
              labels={RADII.map((x) => x.label)}
              hrefs={RADII.map((x) => nightHref(city.slug, p, { r: x.mi }))}
              hidden={others}
              action={`/${city.slug}/night`}
            />

            <NightMap
              pins={pins}
              center={n.anchor}
              walkMi={widened ? WALK_WIDE_MI : Math.min(p.r, WALK_WIDE_MI)}
              rideMi={p.r > WALK_WIDE_MI ? p.r : null}
              route={n.stops}
              moveHref={!n.event ? pinHref : undefined}
              label={`Map of your ${word} in ${city.name}`}
            />

            <ol className="slots">
              <SlotView
                kind="event" title={n.eventStop ? "Event" : "Event (optional)"} chosen={pick("event") ?? n.eventStop}
                swap={nightHref(city.slug, p, { e: undefined, at: n.anchor })}
                slot={s.events} empty={`No events listed nearby ${onDay}${p.t ? ` in the ${PART_LABEL[p.t].toLowerCase()}` : ""}.`}
                note={null} wider={widerLink}
              />
              <SlotView
                kind="eat" title="Eat" sub={n.eat ? null : MEAL[n.part]} wider={widerLink} chosen={pick("eat") ?? n.eat} swap={nightHref(city.slug, p, { eat: undefined })}
                slot={s.eat} empty="No restaurants found nearby." note={n.eatNote}
              />
              <SlotView
                kind="do" title="Do" chosen={pick("do") ?? n.doIt} swap={nightHref(city.slug, p, { do: undefined })}
                slot={s.doIt} empty={`No ${city.name} classics nearby that suit the ${n.part === "e" ? "evening" : "daytime"}.`} note={null} wider={widerLink}
              />
            </ol>

            {n.stops.length >= 2 ? (
              <section className="night-plan" aria-labelledby="plan-h">
                <h2 id="plan-h">Your {word}</h2>
                <PlanStops stops={n.stops} mode={mode} />
                <form method="post" action="/api/lists" className="list-actions">
                  <input type="hidden" name="action" value="save_plan" />
                  <input type="hidden" name="city" value={city.slug} />
                  <input type="hidden" name="query" value={planQuery(city.slug, p)} />
                  <input type="hidden" name="title" value={planTitle(n, dn)} />
                  {p.item ? <input type="hidden" name="item" value={p.item} /> : null}
                  <button type="submit" className="button" data-track="plan_view">
                    {signedIn ? (p.item ? "Save changes and share" : "Save and share your plan") : "See and share your plan"}
                  </button>
                </form>
              </section>
            ) : (
              <p className="field-note night-hint">Pick at least two to see your {word} together, with directions.</p>
            )}
            {n.anchor ? (
              <p className="field-note osm-credit">
                Nearby places, not reviews. Places known to be closed then are left out; still check hours before you go. Data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>.
              </p>
            ) : null}
          </>
        )}
        <p className="field-note"><Link href={here}>Link to this page</Link></p>
      </main>
    </div>
  );
}

function SlotView({ kind, title, sub, chosen, swap, slot, empty, note, wider }: {
  kind: "event" | "eat" | "do"; title: string; sub?: string | null; chosen: Stop | null; swap: string; slot: Slot | null;
  empty: string; note: string | null; wider?: { href: string; label: string } | null;
}) {
  return (
    <li className={`slot slot-${kind}`}>
      <h2><span className={`pin pin-${kind}`} aria-hidden="true" /> {title}{sub ? <span className="slot-sub">{sub}</span> : null}</h2>
      {chosen ? (
        <div className="slot-chosen" data-pin={pinOf(chosen)}>
          {chosen.internal
            ? <Link href={chosen.href} className="eat-name">{chosen.name}</Link>
            : <a href={chosen.href} className="eat-name" target="_blank" rel="noopener">{chosen.name}</a>}
          <span className="eat-detail">{[chosen.when, chosen.detail].filter(Boolean).join(" · ")}</span>
          {note ? <span className="slot-note">{note}</span> : null}
          <Link href={swap} className="link-button quiet" scroll={false}>{kind === "event" ? "Remove" : "Swap"}</Link>
        </div>
      ) : slot && (slot.walk.length || slot.ride.length) ? (
        <>
          {slot.widened ? <p className="field-note">Few within a 10 minute walk; these go up to a mile.</p> : null}
          <ul className="eat-list pick-list">{slot.walk.slice(0, 4).map((r) => <PickRow key={r.key} r={r} />)}</ul>
          {slot.walk.length > 4 ? (
            <details className="eat-more">
              <summary>Show {slot.walk.length - 4} more</summary>
              <ul className="eat-list pick-list">{slot.walk.slice(4).map((r) => <PickRow key={r.key} r={r} />)}</ul>
            </details>
          ) : null}
          {slot.ride.length ? (
            <>
              <h3 className="ride-h">A short ride away</h3>
              <ul className="eat-list pick-list">{slot.ride.map((r) => <PickRow key={r.key} r={r} ride />)}</ul>
            </>
          ) : null}
        </>
      ) : (
        <p className="field-note">
          {empty}
          {wider ? <> <Link href={wider.href} scroll={false}>Try a {wider.label}</Link>.</> : null}
        </p>
      )}
    </li>
  );
}

function PickRow({ r, ride }: { r: Row; ride?: boolean }) {
  const track = r.kind === "event" ? "pick_event" : r.kind === "eat" ? "pick_eat" : "pick_do";
  return (
    <li data-pin={r.pin}>
      {r.internal
        ? <Link href={r.href} className="eat-name">{r.classic ? <><span className="eat-star" aria-hidden="true">★</span> </> : null}{r.name}</Link>
        : <a href={r.href} className="eat-name" target="_blank" rel="noopener">{r.name}</a>}
      <span className="eat-detail">{r.detail} · {ride ? `${r.mi.toFixed(1)} mi, short ride` : milesText(r.mi)}</span>
      <Link href={r.add} className="pick" scroll={false} data-track={track} aria-label={`Add ${r.name} to your plan`}>Add</Link>
    </li>
  );
}
