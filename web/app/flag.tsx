import { cookies } from "next/headers";
import { CITY_COOKIE, isCitySlug } from "@/lib/cities";
import { Star } from "./star";

/**
 * The city's flag across the page. Chicago: two light-blue stripes with the four red stars
 * between them. New York: a blue stripe over an orange one (the city flag's colors), with one
 * mark for each of the five boroughs. Rochester: royal blue over gold (the city flag is royal
 * blue with a white circle), with one ring for that circle. On the home page the band also
 * carries the live count.
 * Pages that belong to no city (Saved, Lists, sign-in) use the city you last picked.
 * The whole page takes the flag's colors (see :root:has(.flag-band-ny) and .flag-band-rochester
 * in globals.css).
 */
export async function Flag({ count, city }: { count?: number; city?: string }) {
  if (!city) {
    const last = (await cookies()).get(CITY_COOKIE)?.value;
    city = isCitySlug(last) ? last : "chicago";
  }
  return (
    <div className={`flag flag-band-${city}`}>
      <span className="flag-stars" aria-hidden="true">
        {city === "ny"
          ? [0, 1, 2, 3, 4].map((i) => <span key={i} className="borough-mark" />)
          : city === "rochester"
            ? <span className="ring-mark" />
            : <><Star /> <Star /> <Star /> <Star /></>}
      </span>
      {count ? (
        <p className="flag-count">
          <strong>{count.toLocaleString("en-US")}</strong> things to do in the next 60 days
        </p>
      ) : null}
    </div>
  );
}
