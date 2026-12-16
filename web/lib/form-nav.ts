/**
 * Tells the filter form whether a navigation came from the form itself.
 *
 * The form's inputs are remounted when the filters change from outside (a chip removed, the
 * back button) so they show the new state. When the change came from the form, the inputs
 * already show it, and remounting would reset the sheet's scroll and open sections; that
 * was the "page jumps" bug. So the form marks its own navigations here, and the remount is
 * skipped when the page that comes back matches what the form asked for.
 *
 * Quick clicks send several requests before the first page comes back. Each one the form asked
 * for counts as its own, so an older page arriving late doesn't remount the inputs and undo the
 * newer clicks (the "some clicks don't stick" bug).
 */
let pending: { q: string; day: boolean }[] = [];
let last: { k: string; same: boolean } | null = null;

function norm(href: string, dropDay = false): string {
  const q = href.split("#")[0].split("?")[1] ?? "";
  return [...new URLSearchParams(q)]
    .filter(([key, v]) => v !== "" && v !== "any" && key !== "limit" && !(dropDay && key === "day"))
    .map(([key, v]) => `${key}=${v}`)
    .sort()
    .join("&");
}

let lastEdit = 0;
/** A filter was just changed by hand. */
export function noteEdit() {
  lastEdit = Date.now();
}

export function markFormNav(href: string) {
  // A new "When" sends no day; the page picks the range's first day and its address carries it.
  // That's still the page the form asked for (it used to count as "from outside" and remount the
  // whole sheet, which reset its scroll: the sheet jumped on every When tap).
  const day = new URLSearchParams(href.split("?")[1] ?? "").has("day");
  pending = [...pending.slice(-9), { q: norm(href), day }];
}

/** For the page's canonical href `k`: true if it's what the form just asked for. */
export function cameFromForm(k: string): boolean {
  if (last?.k === k) return last.same; // several parts of the form ask about the same render
  const i = pending.findIndex((p) => p.q === (p.day ? norm(k) : norm(k, true)));
  // Never redraw the form under someone's finger: if they changed something in the last couple
  // of seconds, their newest choice is still on its way, and redrawing now would undo the boxes
  // they just ticked (filters that "got stuck").
  const same = i >= 0 || Date.now() - lastEdit < 2000;
  // The page that came back answers that request; older ones are done too. Newer ones stay.
  if (same) pending = pending.slice(i + 1);
  else pending = [];
  last = { k, same };
  return same;
}
