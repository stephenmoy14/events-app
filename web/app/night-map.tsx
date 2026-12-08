"use client";

import "leaflet/dist/leaflet.css";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";

export type PinKind = "event" | "eat" | "do" | "start";
export type Pin = {
  id: string;            // matches data-pin on the list row
  kind: PinKind;
  lat: number;
  lon: number;
  name: string;
  detail?: string;
  add?: string;          // link that adds it to the plan
  n?: number;            // its number in the plan (1–3) once chosen
};

type Props = {
  pins: Pin[];
  center: { lat: number; lon: number };
  walkMi?: number | null;
  rideMi?: number | null;
  route?: { lat: number; lon: number }[];
  /** Tap the map to put the starting pin there: an address with __AT__ for "lat,lon". */
  moveHref?: string;
  zoom?: number;
  label: string;
};

const METERS_PER_MILE = 1609.34;
// OpenStreetMap's own tiles: fine for light use with credit. Swap here if traffic grows.
const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const CREDIT = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

/**
 * The plan's map: the walking circle (and the short-ride circle), a pin for every suggestion
 * (event, eat, do: each its own color and shape), the chosen stops numbered and joined in
 * order. Pins and the list beside it stay in step: pointing at a row lights up its pin, and
 * tapping a pin lights up its row. The list works on its own without the map.
 */
export function NightMap({ pins, center, walkMi, rideMi, route = [], moveHref, zoom, label }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const markers = useRef(new Map<string, Leaflet.Marker>());
  const lib = useRef<typeof Leaflet | null>(null);
  const router = useRouter();
  const centerKey = `${center.lat.toFixed(5)},${center.lon.toFixed(5)},${rideMi ?? ""}`;
  const fitted = useRef<string>("");
  const lastPinTap = useRef(0);
  const move = useRef(moveHref);
  move.current = moveHref;

  // Create the map once.
  useEffect(() => {
    let gone = false;
    (async () => {
      const mod = await import("leaflet");
      const L = ((mod as unknown as { default?: typeof Leaflet }).default ?? mod) as typeof Leaflet;
      if (gone || !box.current || map.current) return;
      lib.current = L;
      const m = L.map(box.current, { scrollWheelZoom: false, zoomControl: true, attributionControl: true });
      m.attributionControl.setPrefix(false);
      L.tileLayer(TILES, { maxZoom: 19, attribution: CREDIT }).addTo(m);
      m.setView([center.lat, center.lon], zoom ?? 15);
      m.on("click", (ev: Leaflet.LeafletMouseEvent) => {
        if (!move.current) return;
        const at = `${ev.latlng.lat.toFixed(5)},${ev.latlng.lng.toFixed(5)}`;
        router.push(move.current.replace("__AT__", at), { scroll: false });
      });
      map.current = m;
      layer.current = L.layerGroup().addTo(m);
      draw();
    })();
    return () => {
      gone = true;
      map.current?.remove();
      map.current = null;
      layer.current = null;
      markers.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Redraw whenever the plan changes.
  useEffect(() => { draw(); });

  // List ↔ map: pointing at a row lights up its pin.
  useEffect(() => {
    const on = (e: Event) => {
      // Right after a pin tap the list scrolls under the pointer; don't let that steal the highlight.
      if (Date.now() - lastPinTap.current < 1200) return;
      const row = (e.target as Element | null)?.closest?.("[data-pin]") as HTMLElement | null;
      highlight(row?.dataset.pin ?? null, false);
    };
    document.addEventListener("mouseover", on);
    document.addEventListener("focusin", on);
    return () => { document.removeEventListener("mouseover", on); document.removeEventListener("focusin", on); };
  }, []);

  function highlight(id: string | null, fromMap: boolean) {
    markers.current.forEach((mk, key) => mk.getElement()?.classList.toggle("hl", key === id));
    document.querySelectorAll("[data-pin].pin-hl").forEach((el) => el.classList.remove("pin-hl"));
    if (!id) return;
    const row = document.querySelector(`[data-pin="${CSS.escape(id)}"]`);
    if (!row) return;
    row.classList.add("pin-hl");
    if (fromMap) {
      const d = row.closest("details");
      if (d && !d.open) d.open = true;
      row.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  function draw() {
    const L = lib.current, m = map.current, g = layer.current;
    if (!L || !m || !g) return;
    g.clearLayers();
    markers.current.clear();
    const css = getComputedStyle(document.documentElement);
    const color = (v: string, fallback: string) => css.getPropertyValue(v).trim() || fallback;
    const ink = color("--ink", "#14233a");

    if (walkMi) {
      L.circle([center.lat, center.lon], { radius: walkMi * METERS_PER_MILE, color: ink, weight: 1.5, opacity: 0.55, fillOpacity: 0.04, interactive: false }).addTo(g);
    }
    if (rideMi) {
      L.circle([center.lat, center.lon], { radius: rideMi * METERS_PER_MILE, color: ink, weight: 1.5, dashArray: "6 6", opacity: 0.45, fill: false, interactive: false }).addTo(g);
    }
    if (route.length > 1) {
      L.polyline(route.map((s) => [s.lat, s.lon] as [number, number]), { color: ink, weight: 4, opacity: 0.8, dashArray: "2 8", lineCap: "round", interactive: false }).addTo(g);
    }
    // Suggestions under the chosen stops.
    const sorted = [...pins].sort((a, b) => Number(!!a.n) - Number(!!b.n));
    for (const p of sorted) {
      const html = `<span class="pin pin-${p.kind}${p.n ? " chosen" : ""}"><b>${p.n ?? ""}</b></span>`;
      const size = p.n ? 30 : p.kind === "start" ? 22 : 18;
      const icon = L.divIcon({ className: "pin-wrap", html, iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -size / 2] });
      const mk = L.marker([p.lat, p.lon], { icon, title: p.name, keyboard: true, zIndexOffset: p.n ? 1000 : 0 }).addTo(g);
      mk.bindPopup(() => popup(p), { closeButton: false, autoPanPadding: [24, 24] });
      mk.on("click", () => { lastPinTap.current = Date.now(); highlight(p.id, true); });
      markers.current.set(p.id, mk);
    }
    if (fitted.current !== centerKey && (walkMi || rideMi || route.length > 1)) {
      fitted.current = centerKey;
      const span = (rideMi ?? walkMi ?? 0.5) * METERS_PER_MILE;
      m.fitBounds(L.latLng(center.lat, center.lon).toBounds(span * 2), { padding: [8, 8] });
    }
  }

  function popup(p: Pin): HTMLElement {
    const el = document.createElement("div");
    el.className = "pin-pop";
    const name = document.createElement("strong");
    name.textContent = p.name;
    el.append(name);
    if (p.detail) {
      const d = document.createElement("span");
      d.textContent = p.detail;
      el.append(d);
    }
    if (p.n) {
      const s = document.createElement("span");
      s.className = "pin-in";
      s.textContent = `Stop ${p.n} in your plan`;
      el.append(s);
    } else if (p.add) {
      const a = document.createElement("a");
      a.href = p.add;
      a.textContent = "Add to plan";
      a.dataset.track = p.kind === "event" ? "pick_event" : p.kind === "eat" ? "pick_eat" : "pick_do";
      a.addEventListener("click", (e) => { e.preventDefault(); router.push(p.add!, { scroll: false }); });
      el.append(a);
    }
    return el;
  }

  return (
    <div className="night-map-wrap">
      <div ref={box} className="night-map" role="region" aria-label={label} />
      <ul className="map-legend" aria-label="Map key">
        {pins.some((p) => p.kind === "start") ? <li><span className="pin pin-start" aria-hidden="true" /> Start</li> : null}
        <li><span className="pin pin-event" aria-hidden="true" /> Event</li>
        <li><span className="pin pin-eat" aria-hidden="true" /> Eat</li>
        <li><span className="pin pin-do" aria-hidden="true" /> Do</li>
        {walkMi ? <li><span className="ring" aria-hidden="true" /> {walkMi} mi walk</li> : null}
        {rideMi ? <li><span className="ring dashed" aria-hidden="true" /> {rideMi} mi ride</li> : null}
      </ul>
      {moveHref ? <p className="field-note">Tap the map to move your starting point.</p> : null}
    </div>
  );
}
