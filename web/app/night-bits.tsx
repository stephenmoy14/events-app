"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { track } from "./track";

/**
 * "Near me": asks the browser for a location and starts the plan there. Rounded to about
 * 100 m, so a shared plan doesn't give away someone's exact address.
 */
export function NearMe({ href, city }: { href: string; city: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "no">("idle");
  return (
    <span className="near-me">
      <button
        type="button"
        className="button"
        disabled={state === "busy"}
        onClick={() => {
          if (!navigator.geolocation) { setState("no"); return; }
          setState("busy");
          track("near_me", city);
          navigator.geolocation.getCurrentPosition(
            (pos) => router.push(href.replace("__AT__", `${pos.coords.latitude.toFixed(3)},${pos.coords.longitude.toFixed(3)}`), { scroll: false }),
            () => setState("no"),
            { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
          );
        }}
      >
        {state === "busy" ? "Finding you…" : "Near me"}
      </button>
      {state === "no" ? <span className="field-note"> Couldn’t get your location. Tap the map instead.</span> : null}
    </span>
  );
}

/**
 * How far to look: a slider with four stops (5, 10, 20 min walk, short ride). Moving it
 * reloads the suggestions when you let go. Without JavaScript it's a form with a button.
 */
export function RadiusSlider({ index, labels, hrefs, hidden, action }: {
  index: number; labels: readonly string[]; hrefs: string[]; hidden: [string, string][]; action: string;
}) {
  const router = useRouter();
  const [i, setI] = useState(index);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => setI(index), [index]);
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const go = () => {
      const k = Number(el.value);
      if (k === index) return;
      if (k === labels.length - 1) track("ride_on");
      router.push(hrefs[k], { scroll: false });
    };
    el.addEventListener("change", go);
    return () => el.removeEventListener("change", go);
  }, [index, hrefs, labels.length, router]);
  return (
    <form className="radius" method="get" action={action}>
      {hidden.map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <label htmlFor="radius">How far: <strong>{labels[i]}</strong></label>
      <input
        ref={input} id="radius" name="ri" type="range" min={0} max={labels.length - 1} step={1}
        value={i} onChange={(e) => setI(Number(e.target.value))}
        aria-valuetext={labels[i]}
      />
      <div className="radius-ticks" aria-hidden="true">
        {labels.map((l, k) => <span key={l} className={k === i ? "on" : undefined}>{l}</span>)}
      </div>
      <noscript><button type="submit" className="link-button">Update</button></noscript>
    </form>
  );
}
