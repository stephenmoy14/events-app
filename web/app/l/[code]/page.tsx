import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Flag } from "@/app/flag";
import { getAccount } from "@/lib/account";
import { chicagoDate, chicagoMidnight, TZ } from "@/lib/dates";
import { getSharedList } from "@/lib/lists";
import { AccountBar } from "../../account-bar";
import { dayLabel } from "../../day-strip";
import { EventItem } from "../../event-item";
import { ShareLink } from "../../share-link";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

const longDate = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "long", day: "numeric" });

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const list = await getSharedList((await params).code);
  if (!list) return { title: "List not found | Chicago, for last-minute planners" };
  const description = `${list.events.length} upcoming ${list.events.length === 1 ? "event" : "events"} in Chicago`;
  return { title: `${list.name} | Chicago, for last-minute planners`, description, openGraph: { title: list.name, description } };
}

export default async function SharedListPage({ params }: Props) {
  const { code } = await params;
  const [list, account] = await Promise.all([getSharedList(code), getAccount()]);
  if (!list) notFound();
  const here = `/l/${code}`;
  const today = chicagoDate(new Date());
  const byDay = new Map<string, typeof list.events>();
  for (const e of list.events) {
    const d = chicagoDate(new Date(e.start_at)) < today ? today : chicagoDate(new Date(e.start_at));
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d)!.push(e);
  }
  const past = list.total - list.events.length;

  return (
    <div className="shell narrow">
      <header className="masthead">
        <AccountBar user={account.user} savedCount={account.savedIds.size} back={here} />
        <h1>
          <a className="city home" href="/">Chicago</a>
          <span className="span">shared list</span>
        </h1>
        <Flag />
        <h2 className="list-title">{list.name}</h2>
        <p className="summary">
          {list.events.length} upcoming {list.events.length === 1 ? "event" : "events"} · {list.members}{" "}
          {list.members === 1 ? "person" : "people"}
          {past > 0 ? ` · ${past} already happened` : ""}
        </p>
        <div className="list-actions">
          <ShareLink path={here} title={list.name} label="Share this list" className="button" />
          {!account.user ? (
            <a className="link-button" href={`/login?next=${encodeURIComponent(here)}`}>Sign in to join and add events</a>
          ) : !list.isMember ? (
            <form method="post" action="/api/lists">
              <input type="hidden" name="action" value="join" />
              <input type="hidden" name="code" value={code} />
              <input type="hidden" name="back" value={here} />
              <button type="submit" className="button">Join this list</button>
            </form>
          ) : list.isOwner ? (
            <details className="danger">
              <summary className="link-button quiet">Delete list</summary>
              <form method="post" action="/api/lists">
                <input type="hidden" name="action" value="delete" />
                <input type="hidden" name="list_id" value={list.id} />
                <span>Delete “{list.name}” for everyone? This can’t be undone.</span>
                <button type="submit" className="button danger-button">Delete</button>
              </form>
            </details>
          ) : (
            <form method="post" action="/api/lists">
              <input type="hidden" name="action" value="leave" />
              <input type="hidden" name="list_id" value={list.id} />
              <button type="submit" className="link-button quiet">Leave list</button>
            </form>
          )}
        </div>
      </header>
      <main className="line-area">
        {list.events.length === 0 ? (
          <div className="empty">
            <h2>Nothing on this list yet</h2>
            <p>{list.isMember ? "Add events from the ⋯ menu next to any event." : "Check back once someone adds events."}</p>
            <a href="/">Browse events</a>
          </div>
        ) : (
          <div className="line">
            {[...byDay.entries()].map(([d, events]) => (
              <section key={d} className={d === today ? "stop today" : "stop"} aria-labelledby={`d-${d}`}>
                <h2 id={`d-${d}`}>
                  <span className="marker" aria-hidden="true" />
                  <span className="day">{dayLabel(d, today)}</span>
                  <span className="date">{longDate.format(chicagoMidnight(d))}</span>
                </h2>
                <ul className="events">
                  {events.map((e) => (
                    <EventItem key={e.id} e={e} save={{ signedIn: !!account.user, saved: account.savedIds.has(e.id), back: here }} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
