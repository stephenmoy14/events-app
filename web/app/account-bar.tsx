import type { User } from "@supabase/supabase-js";
import { LocalSavedLink, MergeLocalSaves } from "./account-extras";
import { ThemeToggle } from "./theme-toggle";

/** Top-right: saved events (on this device or in the account), and sign in / out. */
export function AccountBar({ user, savedCount, back }: { user: User | null; savedCount: number; back: string }) {
  if (!user) {
    return (
      <nav className="account" aria-label="Account">
        <a href="/classics">Classics</a>
        <LocalSavedLink />
        <a href={`/login?next=${encodeURIComponent(back)}`}>Sign in</a>
        <ThemeToggle />
      </nav>
    );
  }
  return (
    <nav className="account" aria-label="Account">
      <MergeLocalSaves />
      <a href="/classics">Classics</a>
      <a href="/saved">Saved{savedCount ? ` (${savedCount})` : ""}</a>
      <a href="/lists">Lists</a>
      <form method="post" action="/auth/signout">
        <button type="submit" title={user.email ?? undefined}>Sign out</button>
      </form>
      <ThemeToggle />
    </nav>
  );
}
