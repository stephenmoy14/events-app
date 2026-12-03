import { Star } from "./star";

/**
 * The Chicago flag across the page: two light-blue stripes with the four red stars
 * between them. On the home page the band also carries the live event count.
 */
export function Flag({ count }: { count?: number; city?: string }) {
  return (
    <div className="flag">
      <span className="flag-stars" aria-hidden="true">
        <Star /> <Star /> <Star /> <Star />
      </span>
      {count ? (
        <p className="flag-count">
          <strong>{count.toLocaleString("en-US")}</strong> things to do in the next 60 days
        </p>
      ) : null}
    </div>
  );
}
