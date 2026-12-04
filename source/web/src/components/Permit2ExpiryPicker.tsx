import { useMemo, useState } from "react";

/** Same word check as the app (tools/base.py mentions_permit2): "permit2", "Permit 2", "permit-2". */
const PERMIT2_WORD = /permit\s*-?\s*2/i;

export function mentionsPermit2(text: string): boolean {
  return PERMIT2_WORD.test(text || "");
}

const pad = (n: number) => String(n).padStart(2, "0");
const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function describeLeft(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

type Props = {
  /** Default expiry from Settings, used to fill the picker. */
  defaultSeconds: number;
  /** Longest expiry the policy allows (max_permit_deadline_seconds). */
  maxSeconds: number;
  onConfirm: (expiryUnix: number) => void;
  onCancel: () => void;
  onOpenSettings: () => void;
};

const QUICK: Array<[string, number]> = [
  ["30 min", 1800],
  ["1 hour", 3600],
  ["6 hours", 21600],
  ["24 hours", 86400],
];

/** Settings -> Signing -> Permit2 expiry "Set every time": shown before a request that names Permit2 is sent. */
export function Permit2ExpiryPicker({ defaultSeconds, maxSeconds, onConfirm, onCancel, onOpenSettings }: Props) {
  const start = useMemo(() => new Date(Date.now() + Math.min(defaultSeconds, maxSeconds) * 1000), [defaultSeconds, maxSeconds]);
  const [date, setDate] = useState(toDateInput(start));
  const [time, setTime] = useState(toTimeInput(start));
  const [, setTick] = useState(0);

  const now = Date.now();
  const picked = date && time ? new Date(`${date}T${time}`) : null;
  const pickedMs = picked && !Number.isNaN(picked.getTime()) ? picked.getTime() : null;
  const left = pickedMs !== null ? Math.floor((pickedMs - now) / 1000) : null;
  const error =
    left === null
      ? "Pick a date and a time."
      : left < 60
        ? "That time is too soon or has passed: pick at least 1 minute from now."
        : left > maxSeconds
          ? `That is too far away: at most ${describeLeft(maxSeconds)} from now (the policy's limit).`
          : null;

  const setFromNow = (seconds: number) => {
    const d = new Date(Date.now() + seconds * 1000);
    setDate(toDateInput(d));
    setTime(toTimeInput(d));
    setTick((t) => t + 1);
  };

  return (
    <section className="card setup-card kibo-permit2-picker" role="dialog" aria-labelledby="permit2-picker-title">
      <p className="setup-note kibo-permit2-hint">
        You can also set a default expiry in{" "}
        <button type="button" className="kibo-permit2-link" onClick={onOpenSettings}>
          Settings → Signing
        </button>{" "}
        (Permit2 expiry: Default) so you are not asked every time.
      </p>
      <h4 id="permit2-picker-title" className="settings-subhead">
        When should this Permit2 permission end?
      </h4>
      <p className="setup-note">
        Your request uses Permit2. The spender can use the permission only until this date and time.
      </p>

      <div className="planner-mode-switch kibo-permit2-quick" role="group" aria-label="Quick choices">
        {QUICK.filter(([, s]) => s <= maxSeconds).map(([label, s]) => (
          <button key={label} type="button" className="planner-mode-btn" onClick={() => setFromNow(s)}>
            {label}
          </button>
        ))}
      </div>

      <div className="kibo-permit2-fields">
        <label className="setup-field" htmlFor="permit2-expiry-date">
          <span>Date</span>
          <input
            id="permit2-expiry-date"
            type="date"
            value={date}
            min={toDateInput(new Date(now))}
            max={toDateInput(new Date(now + maxSeconds * 1000))}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label className="setup-field" htmlFor="permit2-expiry-time">
          <span>Time</span>
          <input id="permit2-expiry-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </div>

      <p className={error ? "setup-note kibo-permit2-error" : "setup-note kibo-permit2-summary"} role="status">
        {error ??
          `Ends ${picked!.toLocaleString(undefined, {
            weekday: "short",
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })} (in ${describeLeft(left!)}).`}
      </p>

      <div className="warn-card-actions">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={error !== null}
          onClick={() => {
            if (pickedMs !== null && error === null) onConfirm(Math.floor(pickedMs / 1000));
          }}
        >
          Run with this expiry
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}
