import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getWrapped, thisYear } from "@/lib/wrapped";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Your ${(await params).year} Wrapped | Last Minute Planners`, robots: { index: false } };
}

/** Your year on Last Minute Planners, across every city. Private; share the card if you like. */
export default async function WrappedPage({ params }: Props) {
  const year = Number((await params).year);
  if (!Number.isInteger(year) || year < 2026 || year > thisYear()) notFound();
  const { signedIn, ready, w } = await getWrapped(year);
  if (!signedIn) redirect(`/login?next=/wrapped/${year}`);
  const sofar = year === thisYear();

  return (
    <div className="shell narrow">
      <header className="masthead">
        <h1 className="page-title">Your {year}{sofar ? " so far" : ""}</h1>
        <p className="summary">Last Minute Planners Wrapped, from what you marked “I went”. Only you can see this.</p>
      </header>
      <main className="line-area wrapped">
        {!ready ? (
          <p className="notice">Wrapped isn’t switched on yet (database updates 0021 and 0022).</p>
        ) : !w || !w.went.length ? (
          <div className="empty">
            <h2>Nothing marked yet</h2>
            <p>
              After you go to something, open the Past tab in <Link href="/saved?tab=past">Just me</Link> or a group and
              tap “I went”. Your year adds up here.
            </p>
            {w && (w.starred || w.plans) ? (
              <p>So far this year you starred {w.starred} {w.starred === 1 ? "event" : "events"} and made {w.plans} {w.plans === 1 ? "plan" : "plans"}.</p>
            ) : null}
          </div>
        ) : (
          <>
            <ol className="wr-cards">
              <li className="wr-card wr-big">
                <span className="wr-num">{w.went.length}</span>
                <span className="wr-label">{w.went.length === 1 ? "thing you went to" : "things you went to"}</span>
              </li>
              {w.categories.length ? (
                <li className="wr-card">
                  <span className="wr-kicker">Your top {w.categories.length === 1 ? "kind" : "kinds"}</span>
                  <span className="wr-value">{w.categories.map((c) => c.label).join(", ")}</span>
                </li>
              ) : null}
              {w.neighborhood ? (
                <li className="wr-card">
                  <span className="wr-kicker">Favorite neighborhood</span>
                  <span className="wr-value">{w.neighborhood.name}</span>
                  <span className="wr-small">{w.neighborhood.n} {w.neighborhood.n === 1 ? "time" : "times"}</span>
                </li>
              ) : null}
              {w.venue ? (
                <li className="wr-card">
                  <span className="wr-kicker">Most-visited venue</span>
                  <span className="wr-value">{w.venue.name}</span>
                  <span className="wr-small">{w.venue.n} times</span>
                </li>
              ) : null}
              {w.busiestMonth ? (
                <li className="wr-card">
                  <span className="wr-kicker">Busiest month</span>
                  <span className="wr-value">{w.busiestMonth.month}</span>
                  <span className="wr-small">{w.busiestMonth.n} outings</span>
                </li>
              ) : null}
              {w.classics.length ? (
                <li className="wr-card">
                  <span className="wr-kicker">Classics checked off</span>
                  <span className="wr-value">{w.classics.length}</span>
                  <span className="wr-small">{w.classics.slice(0, 4).join(", ")}{w.classics.length > 4 ? "…" : ""}</span>
                </li>
              ) : null}
              {w.friends.length ? (
                <li className="wr-card">
                  <span className="wr-kicker">Went with most</span>
                  <span className="wr-value">{w.friends.map((f) => f.name).join(", ")}</span>
                </li>
              ) : null}
              {w.cities.length > 1 ? (
                <li className="wr-card">
                  <span className="wr-kicker">Cities</span>
                  <span className="wr-value">{w.cities.join(", ")}</span>
                </li>
              ) : null}
              <li className="wr-card">
                <span className="wr-kicker">Also</span>
                <span className="wr-small">{w.starred} starred · {w.plans} {w.plans === 1 ? "plan" : "plans"} made</span>
              </li>
            </ol>
            <p className="list-actions">
              <a className="button" href={`/wrapped/${year}/card`} download={`last-minute-planners-${year}.png`}>Save the card to share</a>
            </p>
            <details className="wr-list">
              <summary>Everything you went to</summary>
              <ul>{w.went.map((x, i) => <li key={i}>{x.title}</li>)}</ul>
            </details>
          </>
        )}
      </main>
    </div>
  );
}
