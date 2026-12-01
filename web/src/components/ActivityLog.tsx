import { annotateAddressesWithNames } from "../state";

export interface ActivityLogProps {
  logs: string[];
  displayNames?: Record<string, string>;
}

function parseLogEntry(entry: string): { dateTime: string; task: string } {
  const match = entry.match(
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)\s+(.*)$/
  );
  if (!match) {
    return { dateTime: "—", task: entry };
  }
  const [, iso, task] = match;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return { dateTime: iso, task };
  }
  const dateTime = parsed.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return { dateTime, task };
}

export function ActivityLog({ logs, displayNames }: ActivityLogProps) {
  if (logs.length === 0) {
    return <p className="sayit-logs-empty">No activity recorded yet.</p>;
  }

  return (
    <div className="sayit-logs-table-wrap">
      <table className="sayit-logs-table">
        <thead>
          <tr>
            <th scope="col">Date &amp; Time</th>
            <th scope="col">Task</th>
          </tr>
        </thead>
        <tbody>
          {logs.map((entry, idx) => {
            const { dateTime, task } = parseLogEntry(entry);
            return (
              <tr key={`${idx}-${entry}`}>
                <td className="sayit-logs-time">{dateTime}</td>
                <td className="sayit-logs-task">{annotateAddressesWithNames(task, displayNames)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
