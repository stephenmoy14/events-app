import Link from "next/link";
import { cityOf, tzOf } from "@/lib/cities";
import { formatTime, isAllDay } from "@/lib/dates";
import { type Group, type GroupItem, isUpcoming, names } from "@/lib/groups";
import { SITE_URL } from "@/lib/site";
import { ShareLink } from "./share-link";
import { Icon, ICON } from "./icons";

const dayFmt = (tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" });

/**
 * One group (or Just me): Upcoming and Past tabs. Upcoming: who's in. Past: who went, with
 * notes. Anyone in the group can remove anything. People with the link who aren't in the group
 * see the items but not who's in it.
 */
export function GroupView({ g, tab, here, userId, signedIn }: {
  g: Group; tab: "upcoming" | "past"; here: string; userId: string | null; signedIn: boolean;
}) {
  const me = g.kind === "me";
  const now = Date.now();
  const upcoming = g.items.filter((i) => isUpcoming(i, now));
  const past = g.items.filter((i) => !isUpcoming(i, now)).reverse();
  const shown = tab === "past" ? past : upcoming;
  const base = here.split("?")[0];
  const invite = `${SITE_URL}/l/${g.code}`;
  const mailto = `mailto:?subject=${encodeURIComponent(`Join “${g.name}” on Last Minute Planners`)}&body=${encodeURIComponent(
    `I made a group for things we want to do together. Join it here:\n\n${invite}\n`,
  )}`;

  return (
    <>
      <header className="masthead">
        <h1 className="page-title">{me ? "Just me" : g.name}</h1>
        <p className="summary">
          {me
            ? "Events you star and plans you keep. Only you can see this."
            : `${g.members} ${g.members === 1 ? "person" : "people"} · ${upcoming.length} coming up`}
        </p>
        {!me && g.isMember && g.people.length ? (
          <ul className="g-people" aria-label="In this group">
            {g.people.map((p) => (
              <li key={p.id}>
                {p.avatar
                  ? // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.avatar} alt="" width={28} height={28} referrerPolicy="no-referrer" />
                  : <span className="g-initial" aria-hidden="true">{p.name.slice(0, 1).toUpperCase()}</span>}
                <span>{p.id === userId ? "You" : p.name}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {!me ? (
          <div className="list-actions">
            <ShareLink path={`/l/${g.code}`} title={g.name} label="Share invite link" className="button" />
            {g.isMember ? <a className="link-button" href={mailto}><Icon d={ICON.mail} />Invite by email</a> : null}
            {!signedIn ? (
              <a className="link-button" href={`/login?next=${encodeURIComponent(here)}`}>Sign in to join</a>
            ) : !g.isMember ? (
              <form method="post" action="/api/lists">
                <input type="hidden" name="action" value="join" />
                <input type="hidden" name="code" value={g.code} />
                <input type="hidden" name="back" value={here} />
                <button type="submit" className="button">Join this group</button>
              </form>
            ) : g.isOwner ? (
              <details className="danger">
                <summary className="link-button quiet">Delete group</summary>
                <form method="post" action="/api/lists">
                  <input type="hidden" name="action" value="delete" />
                  <input type="hidden" name="list_id" value={g.id} />
                  <span>Delete “{g.name}” for everyone? This can’t be undone.</span>
                  <button type="submit" className="button danger-button">Delete</button>
                </form>
              </details>
            ) : (
              <form method="post" action="/api/lists">
                <input type="hidden" name="action" value="leave" />
                <input type="hidden" name="list_id" value={g.id} />
                <button type="submit" className="link-button quiet">Leave group</button>
              </form>
            )}
          </div>
        ) : null}
      </header>

      <main className="line-area group">
        <nav className="pills g-tabs" aria-label="Upcoming or past">
          <Link className={tab === "upcoming" ? "pill-link on" : "pill-link"} href={base} scroll={false} aria-current={tab === "upcoming" ? "page" : undefined}>
            Upcoming{upcoming.length ? ` · ${upcoming.length}` : ""}
          </Link>
          <Link className={tab === "past" ? "pill-link on" : "pill-link"} href={`${base}?tab=past`} scroll={false} aria-current={tab === "past" ? "page" : undefined}>
            Past{past.length ? ` · ${past.length}` : ""}
          </Link>
        </nav>

        {shown.length === 0 ? (
          <div className="empty">
            {tab === "past" ? (
              <>
                <h2>Nothing here yet</h2>
                <p>Things {me ? "you" : "the group"} added move here once they’ve happened, so you can mark what you went to.</p>
              </>
            ) : (
              <>
                <h2>Nothing coming up</h2>
                <p>
                  {me
                    ? "Tap the star next to any event to keep it here, or add a plan from the Plan page."
                    : g.isMember ? "Add events from the ⋯ menu next to any event, or add a plan from the Plan page." : "Check back once someone adds something."}
                </p>
                <a href="/">Browse events</a>
              </>
            )}
          </div>
        ) : (
          <ul className="g-items">
            {shown.map((i) => <Item key={i.id} i={i} g={g} past={tab === "past"} here={here} userId={userId} />)}
          </ul>
        )}
      </main>
    </>
  );
}

function Item({ i, g, past, here, userId }: { i: GroupItem; g: Group; past: boolean; here: string; userId: string | null }) {
  const me = g.kind === "me";
  const tz = tzOf(i.city);
  const href = i.kind === "plan" && i.city && i.plan_query ? `/${i.city}/plan?${i.plan_query}`
    : i.event_id && !past ? `/e/${i.event_id}` : i.url;
  const internal = !!href?.startsWith("/");
  const allDay = i.start_at ? isAllDay(i.start_at, i.end_at, tz) : true;
  const mine = i.answers.find((a) => a.user === userId);
  const going = i.answers.filter((a) => a.going).map((a) => (a.user === userId ? "You" : a.name));
  const went = i.answers.filter((a) => a.went).map((a) => (a.user === userId ? "You" : a.name));
  const notes = i.answers.filter((a) => a.note);
  const answerBack = here.includes("tab=past") ? here : here.split("#")[0];

  return (
    <li className="g-item" id={`i-${i.id}`}>
      <div className="g-when">
        {i.start_at ? <span className="g-day">{dayFmt(tz).format(new Date(i.start_at))}</span> : null}
        <span className="g-time">{i.kind === "plan" ? "Plan" : allDay || !i.start_at ? "All day" : formatTime(i.start_at, tz)}</span>
      </div>
      <div className="g-body">
        {href
          ? internal ? <Link className="title" href={href}>{i.title}</Link> : <a className="title" href={href} target="_blank" rel="noopener">{i.title}</a>
          : <span className="title">{i.title}</span>}
        <p className="where">{[i.venue_name, i.city ? cityOf(i.city).name : null].filter(Boolean).join(" · ")}</p>
        {!me && g.isMember && i.added_by ? <p className="g-by">Added by {i.added_by}</p> : null}

        {g.isMember ? (
          <div className="g-actions">
            {!past && !me ? (
              <form method="post" action="/api/lists">
                <input type="hidden" name="action" value="answer" />
                <input type="hidden" name="item_id" value={i.id} />
                <input type="hidden" name="going" value={mine?.going ? "0" : "1"} />
                <input type="hidden" name="back" value={answerBack} />
                <button type="submit" className={mine?.going ? "g-toggle on" : "g-toggle"} aria-pressed={!!mine?.going}>
                  {mine?.going ? "✓ I’m in" : "I’m in"}
                </button>
              </form>
            ) : null}
            {past ? (
              <form method="post" action="/api/lists">
                <input type="hidden" name="action" value="answer" />
                <input type="hidden" name="item_id" value={i.id} />
                <input type="hidden" name="went" value={mine?.went ? "0" : "1"} />
                <input type="hidden" name="back" value={answerBack} />
                <button type="submit" className={mine?.went ? "g-toggle on" : "g-toggle"} aria-pressed={!!mine?.went}>
                  {mine?.went ? "✓ I went" : "I went"}
                </button>
              </form>
            ) : null}
            <form method="post" action="/api/lists" className="g-remove">
              <input type="hidden" name="action" value="remove_item" />
              <input type="hidden" name="item_id" value={i.id} />
              <input type="hidden" name="back" value={answerBack} />
              <button type="submit" className="link-button quiet" aria-label={`Remove ${i.title}`}>Remove</button>
            </form>
          </div>
        ) : null}

        {!me && !past && going.length ? <p className="g-who">{names(going, 3)} {going.length === 1 && going[0] !== "You" ? "is" : "are"} in</p> : null}
        {!me && past && went.length ? <p className="g-who">{names(went, 3)} went</p> : null}

        {past && g.isMember && mine?.went ? (
          <form method="post" action="/api/lists" className="g-note">
            <input type="hidden" name="action" value="answer" />
            <input type="hidden" name="item_id" value={i.id} />
            <input type="hidden" name="back" value={answerBack} />
            <label className="visually-hidden" htmlFor={`n-${i.id}`}>Your note</label>
            <input id={`n-${i.id}`} name="note" defaultValue={mine.note ?? ""} maxLength={280} placeholder="Add a note" />
            <button type="submit" className="link-button">Save</button>
          </form>
        ) : null}
        {past && notes.length ? (
          <ul className="g-notes">
            {notes.filter((a) => a.user !== userId).map((a) => (
              <li key={a.user}><strong>{a.user === userId ? "You" : a.name}:</strong> {a.note}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </li>
  );
}
