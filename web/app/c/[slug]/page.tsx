import type { Metadata } from "next";
import { classicLabel } from "@/lib/cities";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Flag } from "@/app/flag";
import { Icon, ICON } from "@/app/icons";
import { CLASSIC_TYPES, directionsUrl, eventsAt, getClassic, getClassics, goodNow, hoursUrl, seasonText } from "@/lib/classics";
import { chicagoDate, formatTime, isAllDay } from "@/lib/dates";
import { tzOf } from "@/lib/cities";
import { SITE_URL } from "@/lib/site";
import { ClassicsNearby, EatNearby } from "../../nearby";
import { ReportForm } from "../../report-form";

export const revalidate = 600;

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ reported?: string }> };
const dayFmt = (tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" });

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await getClassic((await params).slug);
  if (!c) return { title: "Not found | Chicago, for last-minute planners" };
  const title = `${c.name}: a ${classicLabel(c.city)}`;
  return { title: `${title} | Chicago, for last-minute planners`, description: c.why,
           openGraph: { title, description: c.why, url: `${SITE_URL}/c/${c.slug}`, type: "website" } };
}

export default async function ClassicPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { reported } = await searchParams;
  const [c, all] = await Promise.all([getClassic(slug), getClassics()]);
  if (!c) notFound();
  const events = await eventsAt(c);
  const season = seasonText(c);
  const here = `/c/${c.slug}`;
  const tz = tzOf(c.city);
  const list = `/${c.city ?? "chicago"}/classics`;
  const today = chicagoDate(new Date(), tz);

  return (
    <div className={`shell narrow city-${c.city ?? "chicago"}`}>
      <header className="masthead">
        <h1 className="page-title">Classics</h1>
        <Flag city={c.city ?? "chicago"} />
        <p className="crumbs"><Link href={list}>All classics</Link> › <Link href={`${list}?type=${c.type}`}>{CLASSIC_TYPES[c.type]}</Link></p>
        <h2 className="list-title">{c.name}</h2>
        <p className="summary">
          {CLASSIC_TYPES[c.type]} · {c.area}{c.since ? ` · since ${c.since}` : ""}{c.ages === "21+" ? " · 21+" : ""}
          {season ? ` · ${season}` : ""}
        </p>
        {c.status === "temporarily_closed" ? (
          <p className="notice">Temporarily closed{c.status_note ? `: ${c.status_note}` : ""}.</p>
        ) : null}
      </header>
      <main className="classic-body">
        <p className="classic-why">{c.why}</p>
        {c.tips.length ? (
          <ul className="classic-tips">
            {c.tips.map((t) => <li key={t}>{t}</li>)}
          </ul>
        ) : null}
        <p className="classic-address">{c.address}</p>
        <p className="list-actions">
          <a className="button" href={hoursUrl(c)} target="_blank" rel="noopener"><Icon d={ICON.clock} />Check hours</a>
          <a className="link-button" href={directionsUrl(c)} target="_blank" rel="noopener"><Icon d={ICON.pin} />Directions</a>
          {c.website ? <a className="link-button" href={c.website} target="_blank" rel="noopener"><Icon d={ICON.globe} />Website</a> : null}
        </p>

        {events.length ? (
          <section className="classic-section">
            <h2>Coming up here</h2>
            <ul className="mini-events">
              {events.map((e) => (
                <li key={e.id}>
                  <span className="me-when">
                    {chicagoDate(new Date(e.start_at), tz) === today ? "Today" : dayFmt(tz).format(new Date(e.start_at))}
                    {isAllDay(e.start_at, e.end_at, tz) ? "" : `, ${formatTime(e.start_at, tz)}`}
                  </span>
                  <Link href={`/e/${e.id}`}>{e.title}</Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {goodNow(c) ? (
          <p className="night-cta" data-city={c.city ?? "chicago"}>
            <Link href={`/${c.city ?? "chicago"}/night?at=${c.lat.toFixed(5)},${c.lon.toFixed(5)}&${c.type === "eat" || c.tags.includes("eat") ? "eat" : "do"}=c:${c.slug}`} data-track="night_open_classic">
              <strong>Plan an outing from here</strong>
              <span>Find what’s on nearby and {c.type === "eat" ? "one more thing to do" : "a place to eat"}</span>
            </Link>
          </p>
        ) : null}
        <EatNearby at={c} classics={all} skip={c.slug} label={c.name} city={c.city ?? "chicago"} />
        <ClassicsNearby at={c} classics={all} skip={c.slug} />

        <ReportForm slug={c.slug} name={c.name} status={reported === "1" ? "sent" : reported === "0" ? "failed" : undefined} />
        {c.last_checked ? <p className="field-note">Last checked {c.last_checked}.</p> : null}
      </main>
    </div>
  );
}
