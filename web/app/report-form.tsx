/** "Closed or something wrong?" A small form under each classic; reports go to a review list. */
export function ReportForm({ slug, name, status }: { slug: string; name: string; status?: "sent" | "failed" }) {
  if (status === "sent") {
    return (
      <p className="report-thanks" id="report" role="status">
        Thanks! We’ll check {name} and update the page.
      </p>
    );
  }
  return (
    <details className="report" id="report" open={status === "failed"}>
      <summary>Closed or something wrong?</summary>
      <form method="post" action="/api/report">
        <input type="hidden" name="slug" value={slug} />
        <fieldset>
          <legend>What’s changed at {name}?</legend>
          <label><input type="radio" name="kind" value="closed" required /> Closed for good</label>
          <label><input type="radio" name="kind" value="temporarily_closed" /> Closed for now (renovation, season…)</label>
          <label><input type="radio" name="kind" value="moved" /> Moved</label>
          <label><input type="radio" name="kind" value="other" /> Something else is wrong</label>
        </fieldset>
        <label className="report-note">
          Details (optional)
          <textarea name="note" maxLength={500} rows={3} placeholder="e.g. new address, reopening date" />
        </label>
        <label className="hp" aria-hidden="true">Website <input name="website" tabIndex={-1} autoComplete="off" /></label>
        {status === "failed" ? <p className="error">That didn’t go through. Please try again.</p> : null}
        <button type="submit" className="button">Send</button>
      </form>
    </details>
  );
}
