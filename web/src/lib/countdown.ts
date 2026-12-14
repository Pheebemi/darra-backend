"use client";
import { useEffect, useState } from "react";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
// Nigeria (WAT) is UTC+1 all year, with no daylight saving.
const WAT_OFFSET = HOUR;

/**
 * When an event is over: its end time if the seller set a valid one, otherwise
 * the end of its start day in Nigerian time. Without this fallback an event
 * with no end time would read "ended" the moment it started.
 */
export function eventEndMs(start: string, end?: string | null): number {
  const startMs = new Date(start).getTime();
  if (end) {
    const endMs = new Date(end).getTime();
    if (!Number.isNaN(endMs) && endMs > startMs) return endMs;
  }
  const dayStart = Math.floor((startMs + WAT_OFFSET) / DAY) * DAY - WAT_OFFSET;
  return dayStart + DAY;
}

export type EventPhase =
  | { kind: "upcoming"; days: number; hours: number; minutes: number; seconds: number }
  | { kind: "live" }
  | { kind: "ended" };

export function eventPhase(start: string, end: string | null | undefined, now: number): EventPhase {
  const startMs = new Date(start).getTime();
  if (Number.isNaN(startMs)) return { kind: "ended" };
  if (now >= eventEndMs(start, end)) return { kind: "ended" };
  if (now >= startMs) return { kind: "live" };
  // Round up so the display reaches 00:00:00 exactly when the event starts.
  const left = Math.ceil((startMs - now) / SECOND) * SECOND;
  return {
    kind: "upcoming",
    days: Math.floor(left / DAY),
    hours: Math.floor((left % DAY) / HOUR),
    minutes: Math.floor((left % HOUR) / MINUTE),
    seconds: Math.floor((left % MINUTE) / SECOND),
  };
}

export const pad2 = (n: number) => String(n).padStart(2, "0");

/** "4d 12:03:21", or "12:03:21" on the last day. */
export function shortCountdown(p: Extract<EventPhase, { kind: "upcoming" }>): string {
  const clock = `${pad2(p.hours)}:${pad2(p.minutes)}:${pad2(p.seconds)}`;
  return p.days > 0 ? `${p.days}d ${clock}` : clock;
}

/**
 * The current time, refreshed on each whole second. It is null until the
 * component has mounted, so the server render and the first client render
 * match and no wrong time ever flashes on screen.
 */
export function useNow(intervalMs = SECOND): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const n = Date.now();
      setNow(n);
      timer = setTimeout(tick, intervalMs - (n % intervalMs) + 5);
    };
    tick();
    return () => clearTimeout(timer);
  }, [intervalMs]);
  return now;
}

/** Live phase of an event, updated every second. Null before mount. */
export function useEventPhase(start?: string | null, end?: string | null): EventPhase | null {
  const now = useNow();
  if (!start || now === null) return null;
  return eventPhase(start, end, now);
}
