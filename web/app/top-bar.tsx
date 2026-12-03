import { cookies } from "next/headers";
import { CITY_COOKIE } from "@/lib/cities";
import { currentUser } from "@/lib/supabase";
import { CitySwitcher } from "./city-switcher";
import { MergeLocalSaves } from "./account-extras";
import { NavTabs, SignInLink } from "./nav-tabs";
import { ThemeToggle } from "./theme-toggle";

/**
 * The slim bar on every page: the city switcher (✶ Chicago ▾), the section tabs, and sign in / theme.
 * It lives in the root layout, so it stays put while you move between pages.
 */
export async function TopBar() {
  const { user } = await currentUser();
  const remembered = (await cookies()).get(CITY_COOKIE)?.value;
  return (
    <div className="topbar">
      <div className="topbar-in">
        <CitySwitcher remembered={remembered} />
        <NavTabs remembered={remembered} />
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
