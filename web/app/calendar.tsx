"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { markFormNav } from "@/lib/form-nav";
import { addDays, dayDate, dayFormat, weekday } from "@/lib/dates";
import { type Filters, hrefWith, PAGE_SIZE, WINDOW_DAYS } from "@/lib/events";

const monthName = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const longDay = dayFormat({ weekday: "long", month: "long", day: "numeric" });
const boxDay = dayFormat({ weekday: "short", month: "short", day: "numeric" });

/**
 * Range picker for "Custom": tap a start date, then an end date. Each date shows how many
 * events it has. Folds into a one-line summary once both dates are picked.
 *
 * It's on the page all the time (hidden until Custom is ticked), so tapping Custom shows it at
 * once. The first tap only marks the start, right here; the list loads after the second tap.
 * The picked range lights up right away while the events load. Works without JavaScript:
 * every date is a link to the next state of the range.
 */
export function RangeCalendar({ f, today, range, counts }: {
  f: Filters; today: string; range: [string, string]; counts: Record<string, number>;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const custom = f.when === "custom" && !!f.from;
  // What's been tapped but not loaded yet: a start date, or a whole range on its way.
  const [local, setLocal] = useState<{ from: string; to: string | null } | null>(null);
  const serverKey = `${f.when}|${f.from}|${f.to}|${f.pick}`;
  useEffect(() => setLocal(null), [serverKey]);

  const last = addDays(today, WINDOW_DAYS - 1);
  const server = custom ? { from: range[0], to: f.pick ? null : addDays(range[1], -1) } : null;
  const cur = local ?? server;
  const start = cur?.from ?? null;
  const end = cur?.to ?? null;
  const choosingEnd = !!start && !end;
  const picked = !!start && !!end;
  const max = Math.max(1, ...Object.values(counts));
  const hasCounts = Object.keys(counts).length > 0;
  const months: string[] = [];
  for (let m = today.slice(0, 7); m <= last.slice(0, 7); m = nextMonth(m)) months.push(m);

  const set = (from: string, to: string, pick = false) =>
    hrefWith(f, { when: "custom", from, to, pick, day: null, limit: PAGE_SIZE });
  const linkFor = (d: string) => (choosingEnd && start && d >= start ? set(start, d) : set(d, d, true));
  const shortcuts = rangeShortcuts(today, last);

  const go = (from: string, to: string) => {
    setLocal({ from, to });
    const href = set(from, to);
    markFormNav(href);
    document.documentElement.setAttribute("data-loading", "");
    startTransition(() => router.push(href, { scroll: false }));
  };
  const onDay = (e: React.MouseEvent, d: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    markFormNav(); // a tap in the form, even when it loads nothing yet
    if (choosingEnd && start && d >= start) go(start, d);
    else setLocal({ from: d, to: null }); // just the start: nothing to load yet
  };

  return (
    <details className="calendar" open={!picked || !!local} aria-label="Choose dates">
      <summary className="cal-boxes">
        <span className={`box ${!picked && !choosingEnd ? "active" : ""}`}>
          <small>From</small>
          {start ? boxDay.format(dayDate(start)) : "Pick a date"}
        </span>
        <span className="arrow-to" aria-hidden="true">→</span>
        <span className={`box ${choosingEnd ? "active" : ""}`}>
          <small>To</small>
          {end ? boxDay.format(dayDate(end)) : choosingEnd ? "Pick a date" : "–"}
        </span>
        {picked && !local ? <span className="change">Change</span> : null}
      </summary>

      <p className="cal-status" aria-live="polite">
        {!start ? "Tap the first day you’re free." : choosingEnd ? "Now tap the last day (or the same day again)." : local ? "Loading those days…" : "Tap any date to start a new range."}
      </p>

      {shortcuts.length ? (
        <div className="cal-shortcuts">
          {shortcuts.map((s) => (
            <a key={s.label} href={set(s.from, s.to)} className="pill-link"
              aria-pressed={(start === s.from && end === s.to) || undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                go(s.from, s.to);
              }}>
              {s.label}
            </a>
          ))}
        </div>
      ) : null}

      {months.map((m) => (
        <table key={m} className="month">
          <caption>{monthName.format(new Date(`${m}-01T12:00:00Z`))}</caption>
          <thead>
            <tr>
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => (
                <th key={w} scope="col" abbr={w}>{w[0]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks(m).map((week, wi) => (
              <tr key={wi}>
                {week.map((d, di) => {
                  if (!d) return <td key={di} />;
                  const inWindow = d >= today && d <= last;
                  const n = counts[d] ?? 0;
                  const inRange = !!start && d >= start && d <= (end ?? start);
                  const level = n === 0 ? 0 : n / max > 0.66 ? 3 : n / max > 0.33 ? 2 : 1;
                  const cls = [
                    `busy${level}`,
                    inRange ? "in" : "",
                    inRange && d === start ? "start" : "",
                    inRange && d === (end ?? start) ? "end" : "",
                    d === today ? "today" : "",
                  ].filter(Boolean).join(" ");
                  return (
                    <td key={di} className={inWindow ? cls : undefined}>
                      {inWindow ? (
                        <a
                          href={linkFor(d)}
                          onClick={(e) => onDay(e, d)}
                          aria-label={`${longDay.format(dayDate(d))}${hasCounts ? `: ${n} ${n === 1 ? "event" : "events"}` : ""}`}
                          aria-pressed={inRange || undefined}
                        >
                          <span className="dn">{Number(d.slice(8))}</span>
                          {hasCounts ? <span className="cn">{n}</span> : null}
                        </a>
                      ) : (
                        <span className="dn out">{Number(d.slice(8))}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      ))}
      {hasCounts ? <p className="cal-note">Numbers are events that day with your other filters. Darker days are busier.</p> : null}
    </details>
  );
}

/** Handy ranges inside the window: weekends, next week, and holidays when they're in reach. */
function rangeShortcuts(today: string, last: string): { label: string; from: string; to: string }[] {
  const out: { label: string; from: string; to: string }[] = [];
  const wd = weekday(today);
  const fri = addDays(today, (5 - wd + 7) % 7);
  const thisWeekendStart = wd === 6 || wd === 0 ? today : fri;
  const thisWeekendEnd = wd === 0 ? today : wd === 6 ? addDays(today, 1) : addDays(fri, 2);
  out.push({ label: "This weekend", from: thisWeekendStart, to: thisWeekendEnd });
  const nextFri = wd === 6 || wd === 0 ? addDays(fri, 0) : addDays(fri, 7);
  out.push({ label: "Next weekend", from: nextFri, to: addDays(nextFri, 2) });
  const nextMon = addDays(today, ((1 - wd + 7) % 7) || 7);
  out.push({ label: "Next week", from: nextMon, to: addDays(nextMon, 6) });

  const year = Number(today.slice(0, 4));
  for (const y of [year, year + 1]) {
    const nov1 = weekday(`${y}-11-01`);
    const thanksgiving = addDays(`${y}-11-01`, ((4 - nov1 + 7) % 7) + 21);
    out.push({ label: "Thanksgiving weekend", from: thanksgiving, to: addDays(thanksgiving, 3) });
    out.push({ label: "Christmas", from: `${y}-12-24`, to: `${y}-12-26` });
    out.push({ label: "New Year’s Eve", from: `${y}-12-31`, to: `${y + 1}-01-01` });
  }
  const seen = new Set<string>();
  return out.filter((s) => s.to >= today && s.from <= last && s.to <= last && !seen.has(s.label) && seen.add(s.label))
    .map((s) => ({ ...s, from: s.from < today ? today : s.from }));
}

function nextMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** Weeks of a month as arrays of 7 YYYY-MM-DD (or null for padding). */
function weeks(ym: string): (string | null)[][] {
  const [y, m] = ym.split("-").map(Number);
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const len = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = Array(firstDow).fill(null);
  for (let d = 1; d <= len; d++) cells.push(`${ym}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  const out: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) out.push(cells.slice(i, i + 7));
  return out;
}
