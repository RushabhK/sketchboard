import { useEffect, useState } from "react";
import { Dropdown } from "./Dropdown";
import { TimerIcon } from "./icons";

interface Props {
  endsAt: number | null;
  minutes: number | null;
  onStart: (minutes: number) => void;
  onStop: () => void;
  onDone: () => void;
}

const fmt = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
};

/** Optional countdown in the toolbar for timeboxing design sessions. */
export function Timer({ endsAt, minutes, onStart, onStop, onDone }: Props) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= endsAt) onDone();
    }, 250);
    return () => clearInterval(id);
  }, [endsAt, onDone]);

  const left = endsAt ? endsAt - now : 0;
  const cls = !endsAt ? "" : left <= 0 ? "timer over" : left < 5 * 60_000 ? "timer low" : "timer";
  return (
    <Dropdown
      title="Practice timer"
      trigger={
        <span className={cls}>
          <TimerIcon /> {endsAt ? fmt(left) : "Timer"}
          {endsAt && minutes ? <small> / {minutes}m</small> : null}
        </span>
      }
      items={[
        { label: "Start 45 min", onSelect: () => onStart(45) },
        { label: "Start 60 min", onSelect: () => onStart(60) },
        ...(endsAt ? [{ label: "Stop", onSelect: onStop, separatorBefore: true }] : []),
      ]}
    />
  );
}
