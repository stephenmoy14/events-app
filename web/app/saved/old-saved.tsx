import { getSavedEvents, getSavedPlans, type SavedPlan } from "@/lib/account";
import { addDays } from "@/lib/dates";
import { classicMatcher, getClassics } from "@/lib/classics";
import { Flag } from "@/app/flag";
import { chicagoDate, dayDate, dayFormat } from "@/lib/dates";
import { tzOf } from "@/lib/cities";
import { dayLabel } from "../day-strip";
import { EventItem } from "../event-item";
import { LocalSaved } from "./local-saved";

const longDate = dayFormat({ month: "long", day: "numeric" });

/** Saved as it was before migration 0021 (kept so the page works until it runs). */
export async function OldSaved() {
  const [{ user, events, savedCount }, classics, plans] = await Promise.all([getSavedEvents(), getClassics(), getSavedPlans()]);
  const classicOf = classicMatcher(classics);
  if (!user) {
    // Not signed in: show what's saved on this device, and why an account helps.
    return (
      <div className="shell narrow">
        <header className="masthead">
          <h1 className="page-title">Saved</h1>
          <Flag />
        </header>
        <main className="line-area">
          <LocalSaved />
          <p className="signin-pitch">
            These are saved on this device only. <a href="/login?next=/saved">Sign in</a> to keep them on your phone and
            computer, and to save your usual filters.
          </p>
        </main>
      </div>
    );
  }
  const today = chicagoDate(new Date());
  const byDay = new Map<string, typeof events>();
  for (const e of events) {
    const own = chicagoDate(new Date(e.start_at), tzOf(e.city));
    const d = own < today ? today : own;
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d)!.push(e);
  }
  const past = savedCount - events.length;

  return (
    <div className="shell narrow">
      <header className="masthead">
        <h1 className="page-title">Saved</h1>
        <Flag />
        <p className="summary">
          {events.length ? `${events.length} upcoming saved ${events.length === 1 ? "event" : "events"}` : "No upcoming saved events"}
        </p>
        {past > 0 ? <p className="notice">{past} saved {past === 1 ? "event has" : "events have"} already happened.</p> : null}
      </header>
      <main className="line-area">
        {events.length === 0 ? (
          <div className="empty">
            <h2>Nothing saved yet</h2>
            <p>Tap the star next to any event to keep it here.</p>
            <a href="/">Browse events</a>
          </div>
        ) : (
          <div className="line">
            {[...byDay.entries()].map(([d, list]) => (
              <section key={d} className={d === today ? "stop today" : "stop"} aria-labelledby={`d-${d}`}>
                <h2 id={`d-${d}`}>
                  <span className="marker" aria-hidden="true" />
                  <span className="day">{dayLabel(d, today)}</span>
                  <span className="date">{longDate.format(dayDate(d))}</span>
                </h2>
                <ul className="events">
                  {list.map((e) => (
                    <EventItem key={e.id} e={e} save={{ signedIn: true, saved: true, back: "/saved" }} classic={classicOf(e)} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        <SavedPlans plans={plans.filter((pl) => pl.plan_date >= addDays(today, -1))} />
      </main>
    </div>
  );
}

/** Plans kept from "Make it a night" (yesterday's stay a day, then drop off). */
function SavedPlans({ plans }: { plans: SavedPlan[] }) {
  if (!plans.length) return null;
  return (
    <section className="classic-section saved-plans" aria-labelledby="plans-h">
      <h2 id="plans-h">Saved plans</h2>
      <ul className="eat-list">
        {plans.map((pl) => (
          <li key={pl.id}>
            <a className="eat-name" href={`/${pl.city}/plan?${pl.query}`}>{pl.title.replace(/^Night out · /, "")}</a>
            <form method="post" action="/api/plans" className="eat-mi">
              <input type="hidden" name="action" value="remove" />
              <input type="hidden" name="id" value={pl.id} />
              <input type="hidden" name="back" value="/saved" />
              <button type="submit" className="link-button quiet">Remove</button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}
