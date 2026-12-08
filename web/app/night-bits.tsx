"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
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
