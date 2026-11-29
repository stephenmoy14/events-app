import { Flag } from "@/app/flag";
import { getAccount } from "@/lib/account";
import { getMyLists } from "@/lib/lists";
import { AccountBar } from "../account-bar";
import { ShareLink } from "../share-link";

export const dynamic = "force-dynamic";

export default async function Lists() {
  const [{ signedIn, ready, lists }, account] = await Promise.all([getMyLists(), getAccount()]);
  return (
    <div className="shell narrow">
      <header className="masthead">
        <AccountBar user={account.user} savedCount={account.savedIds.size} back="/lists" />
        <h1>
          <a className="city home" href="/">Chicago</a>
          <span className="span">shared lists</span>
        </h1>
        <Flag />
        <p className="summary">Plan with friends: make a list, add events from the ⋯ menu, send the link.</p>
      </header>
      <main className="line-area">
        {!signedIn ? (
          <p className="signin-pitch">
            <a href="/login?next=/lists">Sign in</a> to make lists. Anyone you send a list to can see it without an
            account; signing in lets them add events too.
          </p>
        ) : !ready ? (
          <p className="notice">Lists aren’t switched on yet (database update 0013).</p>
        ) : (
          <>
            <form className="new-list" method="post" action="/api/lists">
              <input type="hidden" name="action" value="create" />
              <input name="name" aria-label="List name" placeholder="New list, e.g. Weekend with James" maxLength={60} required />
              <button type="submit">Make list</button>
            </form>
            {lists.length === 0 ? (
              <div className="empty">
                <h2>No lists yet</h2>
                <p>Make one above, or pick “Add to a shared list…” in any event’s ⋯ menu.</p>
              </div>
            ) : (
              <ul className="my-lists">
                {lists.map((l) => (
                  <li key={l.id}>
                    <a href={`/l/${l.share_code}`} className="ml-name">{l.name}</a>
                    <span className="ml-meta">
                      {l.items} {l.items === 1 ? "event" : "events"}{l.owner ? "" : " · shared with you"}
                    </span>
                    <ShareLink path={`/l/${l.share_code}`} title={l.name} label="Share link" />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>
    </div>
  );
}
