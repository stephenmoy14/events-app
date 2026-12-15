"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { CATEGORIES } from "@/lib/categories";

const KINDS = CATEGORIES.length;

export type Chip = {
  key: string;
  label: string;
  /** URL params this chip stands for: [name, value] removes that value, [name] removes the param. */
  drop?: [string, string?][];
  /** URL params to add instead (a kind that's off: × turns it back on). */
  add?: [string, string][];
};

/**
 * The filter chips. Removing one takes effect on screen right away (the chip goes, the list dims
 * while the new results load), and several quick removals add up instead of undoing each other:
 * each new link is built from the page we're on minus everything removed so far.
 */
export function AppliedChips({ chips, base, children }: { chips: Chip[]; base: string; children?: React.ReactNode }) {
  const router = useRouter();
  const [removed, setRemoved] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();

  // A new page from the server is the truth again.
  useEffect(() => setRemoved([]), [base]);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-loading", pending);
  }, [pending]);

  const hrefWithout = (keys: string[]) => {
    const [path, q = ""] = base.split("?");
    const picked = chips.filter((c) => keys.includes(c.key));
    const drops = picked.flatMap((c) => c.drop ?? []);
    const adds = picked.flatMap((c) => c.add ?? []);
    const gone = ([name, value]: [string, string]) =>
      name === "limit" || // back to the first page of results
      drops.some(([n, v]) => n === name && (v === undefined || v === value));
    const kept = [...new URLSearchParams(q)].filter((kv) => !gone(kv));
    // Every kind back on is the same as no kind filter.
    const cats = new Set([...kept.filter(([n]) => n === "cat").map(([, v]) => v), ...adds.filter(([n]) => n === "cat").map(([, v]) => v)]);
    const allCats = cats.size >= KINDS;
    const params = [...kept, ...adds].filter(([n]) => !(allCats && n === "cat"));
    const s = new URLSearchParams(params).toString();
    return s ? `${path}?${s}` : path;
  };

  const remove = (e: React.MouseEvent, keys: string[]) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // let "open in new tab" work
    e.preventDefault();
    const next = [...new Set([...removed, ...keys])];
    setRemoved(next);
    startTransition(() => router.push(hrefWithout(next), { scroll: false }));
  };

  const shown = chips.filter((c) => !removed.includes(c.key));
  const removable = shown.filter((c) => c.drop || c.add);
  return (
    <div className="applied" aria-label="Filters in use" aria-busy={pending || undefined}>
      <ul>
        {shown.map((c) => (
          <li key={c.key}>
            {c.drop || c.add ? (
              <a href={hrefWithout([...removed, c.key])} className="chip" aria-label={c.add ? `Turn ${c.label.replace(/^No /, "")} back on` : `Remove ${c.label}`}
                onClick={(e) => remove(e, [c.key])}>
                {c.label} <span aria-hidden="true">×</span>
              </a>
            ) : (
              <span className="chip fixed">{c.label}</span>
            )}
          </li>
        ))}
        {removable.length > 1 ? (
          <li>
            <a href={hrefWithout(chips.filter((c) => c.drop || c.add).map((c) => c.key))} className="chip clear-all"
              onClick={(e) => remove(e, removable.map((c) => c.key))}>
              Clear all
            </a>
          </li>
        ) : null}
      </ul>
      {children}
    </div>
  );
}
