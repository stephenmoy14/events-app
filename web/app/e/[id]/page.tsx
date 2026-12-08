import type { Metadata } from "next";
import { classicLabel } from "@/lib/cities";
import { Flag } from "@/app/flag";
import Link from "next/link";
import { getAccount } from "@/lib/account";
import { googleCalendarUrl } from "@/lib/calendar-links";
import { category, SOURCE_NAMES } from "@/lib/categories";
import { chicagoDate, dayDate, dayFormat, formatTime, isAllDay } from "@/lib/dates";
import { cityOf, tzOf } from "@/lib/cities";
import { getEventsByIds } from "@/lib/events";
import { classicMatcher, CLASSIC_TYPES, getClassics } from "@/lib/classics";
import { ClassicsNearby, EatNearby } from "../../nearby";
import { SITE_URL } from "@/lib/site";
import { outingMeal, outingTitle } from "@/lib/night";
import { SaveNudge } from "../../account-extras";
import { priceText } from "../../event-item";
import { SaveStar } from "../../save-star";
import { ShareButton } from "./share-button";
import { Icon, ICON } from "../../icons";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const fullDate = dayFormat({ weekday: "long", month: "long", day: "numeric" });

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const [e] = await getEventsByIds([id]).catch(() => []);
  if (!e) return { title: "Event not found | Chicago, for last-minute planners" };
  const tz = tzOf(e.city);
  const when = `${fullDate.format(dayDate(chicagoDate(new Date(e.start_at), tz)))}${isAllDay(e.start_at, e.end_at, tz) ? "" : `, ${formatTime(e.start_at, tz)}`}`;
  const description = [when, e.venue_name, priceText(e)].filter(Boolean).join(" · ");
  return {
    title: `${e.title} | Chicago, for last-minute planners`,
    description,
    openGraph: { title: e.title, description, url: `${SITE_URL}/e/${e.id}`, siteName: `${cityOf(e.city).name}, for last-minute planners`, type: "website" },
  };
}

/** One event, shareable: what it is, when, where, and ways to keep it. */
export default async function EventPage({ params }: Props) {
  const { id } = await params;
  const [[e], account, classics] = await Promise.all([getEventsByIds([id]).catch(() => []), getAccount(), getClassics()]);
  const back = `/e/${id}`;

  if (!e) {
    return (
      <div className="shell narrow">
        <header className="masthead">
          <h1 className="page-title">Events</h1>
          <Flag />
        </header>
        <main className="panel">
          <h2>This event has ended</h2>
          <p>It’s no longer listed. Plenty else is on, though.</p>
          <p><Link href="/">See what’s on</Link></p>
        </main>
      </div>
    );
  }

  const tz = tzOf(e.city);
  const home = `/${e.city ?? "chicago"}`;
  const day = chicagoDate(new Date(e.start_at), tz);
  const allDay = isAllDay(e.start_at, e.end_at, tz);
  const cat = category(e.category_group);
  const source = SOURCE_NAMES[e.source_name] ?? e.source_name;
  const price = priceText(e);
  const classic = classicMatcher(classics)(e);
  const at = e.lat != null && e.lon != null ? { lat: e.lat, lon: e.lon } : classic;

  return (
    <div className={`shell narrow city-${e.city ?? "chicago"}`}>
      <header className="masthead">
        <h1 className="page-title">Events</h1>
        <Flag city={e.city ?? "chicago"} />
      </header>

      <main className="panel event-page">
        <p className="ep-cat">
          <i className="dot" style={{ background: cat.color }} aria-hidden="true" /> {cat.label}
        </p>
        <h2>{e.title}</h2>
        <dl className="ep-facts">
          <dt>When</dt>
          <dd>
            {fullDate.format(dayDate(day))}
            {allDay ? ", all day" : `, ${formatTime(e.start_at, tz)}${e.end_at ? ` to ${formatTime(e.end_at, tz)}` : ""}`}
          </dd>
          {e.venue_name ? (<><dt>Where</dt><dd>{e.venue_name}{e.neighborhood ? `, ${e.neighborhood}` : ""}</dd></>) : null}
          {price ? (<><dt>Price</dt><dd className={e.is_free ? "price free" : "price"}>{price}</dd></>) : null}
        </dl>

        <div className="ep-actions">
          <a className="primary" href={e.url} target="_blank" rel="noopener noreferrer"><Icon d={ICON.ticket} size={20} />Details and tickets on {source}</a>
          <div className="ep-row">
            <SaveStar id={e.id} title={e.title} signedIn={!!account.user} initialSaved={account.savedIds.has(e.id)} />
            <ShareButton id={e.id} title={e.title} />
            <a href={googleCalendarUrl(e, `${SITE_URL}/e/${e.id}`)} target="_blank" rel="noopener noreferrer"><Icon d={ICON.google} />Google Calendar</a>
            <a href={`/api/ics/${e.id}`}><Icon d={ICON.calendar} />Apple / Outlook</a>
          </div>
        </div>

        <p className="ep-more">
          <Link href={`${home}?when=custom&from=${day}&to=${day}&day=${day}`}>Everything else on {fullDate.format(dayDate(day))}</Link>
        </p>
        {classic ? (
          <section className="about-venue">
            <p className="sp-kicker"><span aria-hidden="true">★</span> About the venue · a {classicLabel(e.city)}</p>
            <h3><Link href={`/c/${classic.slug}`}>{classic.name}</Link></h3>
            <p className="sp-meta">{CLASSIC_TYPES[classic.type]} · {classic.area}{classic.since ? ` · since ${classic.since}` : ""}</p>
            <p>{classic.why}</p>
            {classic.tips.length ? <p className="field-note">Tip: {classic.tips[0]}</p> : null}
          </section>
        ) : null}
        {at ? (
          <p className="night-cta" data-city={e.city ?? "chicago"}>
            <Link href={`${home}/night?e=${e.id}`} data-track="night_open_event">
              <strong>{outingTitle(e.start_at, e.end_at, tz)}</strong>
              <span>Add {outingMeal(e.start_at, e.end_at, tz)} and one more thing nearby, with a map and directions</span>
            </Link>
          </p>
        ) : null}
        {at ? <EatNearby at={at} classics={classics} skip={classic?.slug} label={e.venue_name || "this event"} city={e.city ?? "chicago"} /> : null}
        {at ? <ClassicsNearby at={at} classics={classics} skip={classic?.slug} /> : null}
        {!account.user ? <SaveNudge next={back} /> : null}
      </main>
    </div>
  );
}
