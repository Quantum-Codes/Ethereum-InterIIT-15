import { useState } from "react";

export interface ActivityLogProps {
  logs: string[];
}

export function ActivityLog({ logs }: ActivityLogProps) {
  const [open, setOpen] = useState(false);

  return (
    <section className="card log-card" aria-labelledby="log-heading">
      <div className="section-header">
        <h2 id="log-heading">Activity log ({logs.length})</h2>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          {open ? "Hide log" : "Show log"}
        </button>
      </div>
      {open ? (
        <pre id="log" className="log-box">
          {logs.length > 0 ? logs.join("\n") : "No events yet."}
        </pre>
      ) : null}
    </section>
  );
}
