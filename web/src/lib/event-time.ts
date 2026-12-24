// Event date maths with no React in it, so server components can use it too.

const HOUR = 3_600_000;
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
