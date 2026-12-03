import Link from "next/link";
import { currentUser } from "@/lib/supabase";
import { MergeLocalSaves } from "./account-extras";
import { NavTabs, SignInLink } from "./nav-tabs";
import { ThemeToggle } from "./theme-toggle";

/**
 * The slim bar on every page: ★ Chicago (home), the section tabs, and sign in / theme.
 * It lives in the root layout, so it stays put while you move between pages.
 */
export async function TopBar() {
  const { user } = await currentUser();
  return (
    <div className="topbar">
      <div className="topbar-in">
        <Link href="/" className="brand" aria-label="Chicago, home">
          <span aria-hidden="true" className="brand-star">✶</span> Chicago
        </Link>
        <NavTabs />
        <div className="topbar-right">
          {user ? (
            <>
              <MergeLocalSaves />
              <form method="post" action="/auth/signout">
                <button type="submit" className="bar-link" title={user.email ?? undefined}>Sign out</button>
              </form>
            </>
          ) : (
            <SignInLink />
          )}
          <ThemeToggle />
        </div>
      </div>
    </div>
  );
}
