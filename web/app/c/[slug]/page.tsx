import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Flag } from "@/app/flag";
import { CLASSIC_TYPES, directionsUrl, eventsAt, getClassic, getClassics, hoursUrl, seasonText } from "@/lib/classics";
import { chicagoDate, formatTime, isAllDay, TZ } from "@/lib/dates";
import { SITE_URL } from "@/lib/site";
import { ClassicsNearby, EatNearby } from "../../nearby";
import { ReportForm } from "../../report-form";

export const revalidate = 600;

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ reported?: string }> };
const dayFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await getClassic((await params).slug);
  if (!c) return { title: "Not found | Chicago, for last-minute planners" };
  const title = `${c.name}: a Chicago classic`;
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
  const today = chicagoDate(new Date());

  return (
    <div className="shell narrow">
      <header className="masthead">
        <h1 className="page-title">Classics</h1>
        <Flag />
        <p className="crumbs"><Link href="/classics">All classics</Link> › <Link href={`/classics?type=${c.type}`}>{CLASSIC_TYPES[c.type]}</Link></p>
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
          <a className="button" href={hoursUrl(c)} target="_blank" rel="noopener">Check hours</a>
          <a className="link-button" href={directionsUrl(c)} target="_blank" rel="noopener">Directions</a>
          {c.website ? <a className="link-button" href={c.website} target="_blank" rel="noopener">Website</a> : null}
        </p>

        {events.length ? (
          <section className="classic-section">
            <h2>Coming up here</h2>
            <ul className="mini-events">
              {events.map((e) => (
                <li key={e.id}>
                  <span className="me-when">
                    {chicagoDate(new Date(e.start_at)) === today ? "Today" : dayFmt.format(new Date(e.start_at))}
                    {isAllDay(e.start_at, e.end_at) ? "" : `, ${formatTime(e.start_at)}`}
                  </span>
                  <Link href={`/e/${e.id}`}>{e.title}</Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <EatNearby at={c} classics={all} skip={c.slug} label={c.name} />
        <ClassicsNearby at={c} classics={all} skip={c.slug} />

        <ReportForm slug={c.slug} name={c.name} status={reported === "1" ? "sent" : reported === "0" ? "failed" : undefined} />
        {c.last_checked ? <p className="field-note">Last checked {c.last_checked}.</p> : null}
      </main>
    </div>
  );
}
