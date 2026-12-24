"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, ImagePlus } from "lucide-react";
import { Footer, Nav } from "./chrome";
import { Flat } from "./flat";
import s from "./home.module.css";
import type { Stage } from "./stage";
import type { Art, HomeData, Item, Kind } from "./types";

const KINDS: Kind[] = ["ticket", "book", "disc"];

// What the hero wears for a category with nothing on sale: brand art, no name.
const BLANK: Art = { title: "", cover: null };

// The seller's try-on, before they pick a picture.
const YOURS: Record<Kind, Art> = {
  ticket: { title: "Your event", cover: null },
  book: { title: "Your book", cover: null },
  disc: { title: "Your music", cover: null },
};

const SECTIONS = [
  {
    kind: "ticket", key: "events", band: s.events, title: "Events", all: "/products?type=event",
    blurb: "Your ticket is a QR code. It goes to your email and your library, and gets scanned at the gate.",
  },
  {
    kind: "book", key: "books", band: s.books, title: "Books", all: "/products?type=pdf",
    blurb: "Pay once, download it, and find it again in your library any time.",
  },
  {
    kind: "disc", key: "music", band: s.music, title: "Music", all: "/products?type=mp3",
    blurb: "Songs, beats and audio, straight from the people who made them.",
  },
] as const;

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

export function NewHome({ data }: { data: HomeData }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const lists = useMemo<Record<Kind, Item[]>>(
    () => ({ ticket: data.events, book: data.books, disc: data.music }),
    [data],
  );
  const [on, setOn] = useState<Record<Kind, number>>({ ticket: 0, book: 0, disc: 0 });
  const [picture, setPicture] = useState<string | null>(null);
  const [off, setOff] = useState(false);

  // Only the hero's ticket falls back to the partner event; the Events section
  // lists what can still be bought.
  const wearing = (kind: Kind): Item | null => lists[kind][on[kind]] ?? (kind === "ticket" ? data.showcase : null);

  useEffect(() => {
    // ?3d=1 forces the 3D on, ?3d=0 forces the flat version, for testing.
    const force = new URLSearchParams(location.search).get("3d");
    if (force === "0" || (force !== "1" && !canRun3d())) return;
    let gone = false;
    let made: Stage | null = null;

    const boot = async () => {
      try {
        const { Stage } = await import("./stage");
        if (gone || !canvas.current || !root.current) return;
        made = new Stage({
          canvas: canvas.current,
          root: root.current,
          force: force === "1",
          calm: matchMedia("(prefers-reduced-motion: reduce)").matches,
          onReady: () => root.current?.setAttribute("data-live", ""),
          onGiveUp: () => { root.current?.removeAttribute("data-live"); stage.current = null; setOff(true); },
        });
        stage.current = made;
        await made.start(
          { ticket: lists.ticket[0] ?? data.showcase ?? BLANK, book: lists.book[0] ?? BLANK, disc: lists.disc[0] ?? BLANK },
          YOURS,
        );
      } catch {
        // No WebGL after all: the flat objects are already on the page.
        root.current?.removeAttribute("data-live");
      }
    };
    // Text, links and covers come first; the 3D waits until the page is idle.
    const idle = () => ("requestIdleCallback" in window ? requestIdleCallback(boot, { timeout: 2500 }) : setTimeout(boot, 400));
    if (document.readyState === "complete") idle();
    else addEventListener("load", idle, { once: true });

    const el = root.current;
    const surface = canvas.current;
    return () => {
      gone = true;
      removeEventListener("load", idle);
      made?.destroy();
      stage.current = null;
      el?.removeAttribute("data-live");
      surface?.removeAttribute("data-on");
    };
  }, [lists, data.showcase]);

  const choose = (kind: Kind, i: number) => {
    if (on[kind] === i || !lists[kind][i]) return;
    setOn({ ...on, [kind]: i });
    stage.current?.wear(kind, "shop", lists[kind][i]);
  };

  const tryPicture = (file: File | undefined) => {
    if (!file?.type.startsWith("image/")) return;
    if (picture) URL.revokeObjectURL(picture);
    const url = URL.createObjectURL(file);
    setPicture(url);
    KINDS.forEach((k) => stage.current?.wear(k, "sell", { ...YOURS[k], cover: url }));
  };

  // Dragging turns the object; a plain tap still opens the product.
  const grab = (kind: Kind) => {
    let x: number | null = null;
    let moved = 0;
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
      onPointerUp: () => { x = null; stage.current?.hold(kind, false); },
      onPointerCancel: () => { x = null; stage.current?.hold(kind, false); },
      onLostPointerCapture: () => { x = null; stage.current?.hold(kind, false); },
      onDragStart: (e: React.DragEvent) => e.preventDefault(),
      onClickCapture: (e: React.MouseEvent) => { if (moved > 6) { e.preventDefault(); e.stopPropagation(); } },
    };
  };
  const grabs = useRef<Record<Kind, ReturnType<typeof grab>> | null>(null);
  grabs.current ??= { ticket: grab("ticket"), book: grab("book"), disc: grab("disc") };

  const slot = (kind: Kind, name: "hero" | "main", cls = "") => {
    const item = wearing(kind);
    const props = {
      className: `${s.slot} ${s.drag} ${cls}`,
      "data-slot3d": `${kind}:${name}`,
      ...grabs.current![kind],
    };
    const flat = <Flat art={item ?? BLANK} shape={kind} eager={name === "hero"} />;
    return item
      ? <Link href={item.href} draggable={false} aria-label={`Open ${item.title}`} {...props}>{flat}</Link>
      : <div {...props}>{flat}</div>;
  };

  return (
    <div ref={root} className={s.page}>
      <canvas ref={canvas} className={s.canvas} aria-hidden="true" hidden={off} />
      <Nav />
      <main>
        <section className={`${s.band} ${s.hero}`}>
          <h1><span>Books,</span><span>beats and</span><span>tickets.</span></h1>
          <div className={s.cluster}>
            {slot("disc", "hero", s.heroDisc)}
            {slot("book", "hero", s.heroBook)}
            {slot("ticket", "hero", s.heroTicket)}
          </div>
          <div className={`${s.front} mt-4 max-w-md sm:mt-8`}>
            <p className="mb-4 text-lg font-medium leading-snug sm:mb-6 sm:text-xl">
              <span className="hidden sm:inline">Buy straight from the people who make them. </span>
              Pay in naira. Files land in your library, tickets in your email.
            </p>
            <div className="flex flex-wrap gap-2 sm:gap-3">
              <Link href="/products" className={s.solid}>Browse Darra</Link>
              <Link href="#sell" className={s.line}>Sell yours</Link>
            </div>
          </div>
        </section>

        {/* A category with nothing on sale is left out rather than shown empty. */}
        {SECTIONS.filter((sec) => lists[sec.kind].length > 0).map((sec, n) => {
          const items = lists[sec.kind];
          const at = on[sec.kind];
          return (
            <section key={sec.key} id={sec.key} className={`${s.band} ${s.category} ${sec.band} ${n % 2 ? s.flip : ""}`}>
              <div>
                <h2>{sec.title}</h2>
                <div className={`${s.front} mt-7 max-w-xl`}>
                  <p className="mb-7 max-w-md text-lg leading-snug" style={{ color: "var(--soft)" }}>{sec.blurb}</p>
                  <ul className={s.list}>
                    {items.map((item, i) => (
                      <li key={item.id} data-on={items.length > 1 && i === at ? "" : undefined}
                        onPointerEnter={(e) => e.pointerType === "mouse" && choose(sec.kind, i)}>
                        <Link href={item.href} onFocus={() => choose(sec.kind, i)}>
                          <span>{item.title}</span>
                          <span>{item.price}</span>
                          <span>{item.when ?? item.seller}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <Link href={sec.all} className="mt-6 inline-flex min-h-11 items-center gap-2 text-lg font-bold underline-offset-4 hover:underline">
                    All {sec.title.toLowerCase()} <ArrowRight className="h-5 w-5" />
                  </Link>
                </div>
              </div>
              <div className={s.slotBox}>
                {slot(sec.kind, "main")}
                {items.length > 1 && (
                  <div className={`${s.front} ${s.picker} items-center justify-center gap-2 pb-6`}>
                    <button type="button" aria-label="Previous" onClick={() => choose(sec.kind, (at + items.length - 1) % items.length)} className="grid h-11 w-11 place-items-center rounded-full"><ChevronLeft /></button>
                    <span className="min-w-12 text-center font-bold tabular-nums" aria-live="polite">{at + 1} of {items.length}</span>
                    <button type="button" aria-label="Next" onClick={() => choose(sec.kind, (at + 1) % items.length)} className="grid h-11 w-11 place-items-center rounded-full"><ChevronRight /></button>
                  </div>
                )}
              </div>
            </section>
          );
        })}

        {data.latest.length > 0 && (
          <section className={`${s.band} ${s.shelf} py-20 sm:py-28`}>
            <div className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
              <h2 className="text-5xl font-extrabold leading-none tracking-[-0.045em] sm:text-7xl">Just added</h2>
              <Link href="/products" className="inline-flex min-h-11 items-center gap-2 text-lg font-bold text-accent-link underline-offset-4 hover:underline">
                See everything <ArrowRight className="h-5 w-5" />
              </Link>
            </div>
            <ul className={s.row} tabIndex={0} aria-label="Just added products">
              {data.latest.map((item) => (
                <li key={item.id} className={s.item} data-shape={item.shape}>
                  <Link href={item.href} className="block">
                    <div className={s.flatSlot}><Flat art={item} shape={item.shape} /></div>
                    <p className="mt-10 line-clamp-2 text-lg font-bold leading-tight tracking-tight">{item.title}</p>
                    <p className="mt-1 truncate text-body">{item.seller}</p>
                    <p className="mt-1 font-bold tabular-nums">{item.price}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section id="sell" className={`${s.band} ${s.sell}`}>
          <h2>Now try yours.</h2>
          <div className={s.trio}>
            {KINDS.map((k) => (
              <div key={k} className={s.slot} data-slot3d={`${k}:sell`}>
                <Flat art={{ ...YOURS[k], cover: picture }} shape={k} />
              </div>
            ))}
          </div>
          <div className={`${s.front} flex flex-wrap items-end justify-between gap-8`}>
            <p className="max-w-xl text-lg font-medium leading-snug sm:text-xl">
              Pick any picture and see it as a ticket, a book and a record. It stays on your device.
              When you open a store, Darra takes the payments, delivers the files and scans the tickets.
            </p>
            <div className="flex flex-wrap gap-2 sm:gap-3">
              <label className={s.solid}>
                <ImagePlus className="h-5 w-5" /> {picture ? "Try another picture" : "Pick a picture"}
                <input id="try-picture" type="file" accept="image/*" className="sr-only"
                  onChange={(e) => { tryPicture(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              <Link href="/register" className={s.line}>Open a store</Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
