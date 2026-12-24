"use client";
import { useEffect, useRef, useState } from "react";
import type { Looks, Stage } from "./stage";
import type { Kind } from "./types";

/** Whether this device should be asked to run the 3D at all. */
function canRun3d() {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  if (nav.connection?.saveData || /2g|3g/.test(nav.connection?.effectiveType ?? "")) return false;
  if ((nav.deviceMemory ?? 8) < 3 || (nav.hardwareConcurrency ?? 8) < 4) return false;
  return !!document.createElement("canvas").getContext("webgl2");
}

/** Dragging turns the object; a plain tap still opens whatever it links to. */
function grabber(stage: React.RefObject<Stage | null>, kind: Kind) {
  let x: number | null = null;
  let moved = 0;
  const drop = () => { x = null; stage.current?.hold(kind, false); };
  return {
    onPointerDown: (e: React.PointerEvent) => { x = e.clientX; moved = 0; stage.current?.hold(kind, true); },
    onPointerMove: (e: React.PointerEvent) => {
      if (x === null) return;
      const dx = e.clientX - x;
      x = e.clientX;
      moved += Math.abs(dx);
      if (moved > 6 && !e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
      stage.current?.turn(kind, dx);
    },
    onPointerUp: drop,
    onPointerCancel: drop,
    onLostPointerCapture: drop,
    onDragStart: (e: React.DragEvent) => e.preventDefault(),
    onClickCapture: (e: React.MouseEvent) => { if (moved > 6) { e.preventDefault(); e.stopPropagation(); } },
  };
}

/**
 * Runs the 3D over a page. Put `root` on the page, `canvas` on a canvas inside
 * it, and mark each box an object should fill with data-slot3d="book:main".
 * Until it is ready, and on devices that should not run it, the flat objects
 * already in those boxes are what people see.
 */
export function useStage(looks: Partial<Record<Kind, Looks>>) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const [off, setOff] = useState(false);
  const [grab] = useState(() => ({
    ticket: grabber(stage, "ticket"), book: grabber(stage, "book"),
    disc: grabber(stage, "disc"), card: grabber(stage, "card"),
  }));
  // The scene is rebuilt only when what it starts with really changes, not on
  // every render that happens to pass a new object with the same contents.
  const key = JSON.stringify(looks);

  useEffect(() => {
    // ?3d=1 forces the 3D on, ?3d=0 forces the flat version, for testing.
    const force = new URLSearchParams(location.search).get("3d");
    if (force === "0" || (force !== "1" && !canRun3d())) return;
    const el = root.current;
    const surface = canvas.current;
    const first = JSON.parse(key) as Partial<Record<Kind, Looks>>;
    let gone = false;
    let made: Stage | null = null;

    const boot = async () => {
      try {
        const { Stage } = await import("./stage");
        if (gone || !surface || !el) return;
        made = new Stage({
          canvas: surface,
          root: el,
          kinds: Object.keys(first) as Kind[],
          force: force === "1",
          calm: matchMedia("(prefers-reduced-motion: reduce)").matches,
          onReady: () => el.setAttribute("data-live", ""),
          onGiveUp: () => { el.removeAttribute("data-live"); stage.current = null; setOff(true); },
        });
        stage.current = made;
        await made.start(first);
      } catch {
        // No WebGL after all: the flat objects are already on the page.
        el?.removeAttribute("data-live");
      }
    };
    // Text, links and covers come first; the 3D waits until the page is idle.
    const idle = () => ("requestIdleCallback" in window ? requestIdleCallback(boot, { timeout: 2500 }) : setTimeout(boot, 400));
    if (document.readyState === "complete") idle();
    else addEventListener("load", idle, { once: true });

    return () => {
      gone = true;
      removeEventListener("load", idle);
      made?.destroy();
      stage.current = null;
      el?.removeAttribute("data-live");
      surface?.removeAttribute("data-on");
    };
  }, [key]);

  return { root, canvas, stage, off, grab };
}
