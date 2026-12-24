"use client";
import { pad2, useEventPhase } from "@/lib/countdown";
import { gutter } from "@/components/kit";
import { cn } from "@/lib/utils";

/**
 * The live countdown, as large as the screen allows. Before the page mounts it
 * shows "--", so the server and first client render match and nothing jumps
 * when the real numbers arrive.
 */
export function CountdownBand({ start, end, line }: { start: string; end?: string; line: string }) {
  const phase = useEventPhase(start, end);

  if (phase?.kind === "live" || phase?.kind === "ended") {
    const live = phase.kind === "live";
    return (
      <section className={cn("py-10 sm:py-14", gutter, live ? "bg-ok-soft" : "bg-inset")}>
        <p className={cn("flex items-center gap-4 text-3xl font-extrabold tracking-[-0.04em] sm:text-6xl", live ? "text-ok" : "text-subtle")}>
          {live && <span className="size-4 animate-pulse rounded-full bg-ok sm:size-6" />}
          {live ? "Happening now" : "This event is over"}
        </p>
      </section>
    );
  }

  const up = phase?.kind === "upcoming" ? phase : null;
  const units: [string, string][] = [
    ["days", up ? pad2(up.days) : "--"],
    ["hours", up ? pad2(up.hours) : "--"],
    ["mins", up ? pad2(up.minutes) : "--"],
    ["secs", up ? pad2(up.seconds) : "--"],
  ];
  return (
    <section aria-label="Countdown to the event" className={cn("bg-surface py-10 sm:py-16", gutter)}>
      {/* role="timer" is not read out on every tick; the date is the readable version. */}
      <div role="timer" className="grid grid-cols-4 gap-x-2 text-ink sm:gap-x-6">
        {units.map(([label, value]) => (
          <div key={label}>
            <p className="text-[clamp(3.25rem,18.5vw,17rem)] font-extrabold leading-[0.85] tracking-[-0.07em] tabular-nums">{value}</p>
            <p className="mt-2 text-base font-bold text-body sm:mt-4 sm:text-2xl">{label}</p>
          </div>
        ))}
      </div>
      <p className="mt-6 text-lg font-bold text-accent-link sm:mt-10 sm:text-2xl">{line}</p>
    </section>
  );
}
