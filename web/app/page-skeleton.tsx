/**
 * What a page looks like while it loads: the same layout with grey blocks, so a tap switches
 * pages right away instead of waiting on the server.
 */
export function PageSkeleton({ kind }: { kind: "events" | "list" | "detail" }) {
  const rows = Array.from({ length: kind === "detail" ? 3 : 7 });
  const head = (
    <header className="masthead" aria-hidden="true">
      <span className="sk sk-title" />
      <span className="sk sk-band" />
      <span className="sk sk-line" style={{ width: "60%" }} />
    </header>
  );
  const list = (
    <ul className="sk-list" aria-hidden="true">
      {rows.map((_, i) => (
        <li key={i}>
          <span className="sk sk-time" />
          <span className="sk-body">
            <span className="sk sk-line" style={{ width: `${70 - (i % 3) * 12}%` }} />
            <span className="sk sk-line small" style={{ width: `${45 - (i % 2) * 10}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className={kind === "events" ? "shell" : "shell narrow"} aria-busy="true">
      <p className="visually-hidden" role="status">Loading…</p>
      {head}
      {kind === "events" ? (
        <aside className="sidebar" aria-hidden="true">
          <span className="sk sk-block" />
        </aside>
      ) : null}
      <main className={kind === "events" ? "line-area" : "night"} aria-hidden="true">
        {kind === "events" ? <span className="sk sk-strip" /> : null}
        {kind === "detail" ? <span className="sk sk-block" /> : null}
        {list}
      </main>
    </div>
  );
}
