"use client";

import Image from "next/image";
import { useState } from "react";
import { COVER_RATIO, showWhole } from "./fit";
import { QR_ROWS, QR_SIZE } from "./qr";
import s from "./objects.module.css";
import type { Art, Kind } from "./types";

// Flat versions of the objects. They are on the page before any 3D loads, and
// they are all that a slow phone, data saver or a browser without WebGL gets.

const QR_PATH = QR_ROWS.map((row, y) =>
  Array.from({ length: QR_SIZE }, (_, x) => ((row >> (QR_SIZE - 1 - x)) & 1 ? `M${x} ${y}h1v1h-1z` : "")).join(""),
).join("");

function Cover({ art, shape, eager }: { art: Art; shape: Kind; eager?: boolean }) {
  const [whole, setWhole] = useState(false);
  if (!art.cover) {
    return <div className={s.plain} data-kind={shape}><span>{art.title}</span></div>;
  }
  const measure = (img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth) setWhole(showWhole(img.naturalWidth / img.naturalHeight, COVER_RATIO[shape]));
  };
  const cls = `absolute inset-0 h-full w-full ${whole ? "object-contain" : "object-cover object-[50%_30%]"}`;
  const soft = "absolute inset-0 h-full w-full scale-125 object-cover blur-xl";
  // Local files the visitor picked, and the dev server, skip the optimiser.
  if (/^blob:|\/\/(localhost|127\.0\.0\.1)/.test(art.cover)) {
    return (
      <>
        {whole && <img src={art.cover} alt="" className={soft} />}
        <img src={art.cover} alt="" draggable={false} ref={measure} onLoad={(e) => measure(e.currentTarget)} className={cls} />
      </>
    );
  }
  return (
    <>
      {whole && <Image src={art.cover} alt="" fill sizes="32px" className={soft} />}
      <Image src={art.cover} alt="" fill draggable={false} loading={eager ? "eager" : "lazy"} ref={measure} onLoad={(e) => measure(e.currentTarget)}
        sizes="(max-width: 767px) 60vw, 30vw" className={cls} />
    </>
  );
}

export function Flat({ art, shape, eager }: { art: Art; shape: Kind; eager?: boolean }) {
  const cover = <Cover art={art} shape={shape} eager={eager} />;
  if (shape === "ticket") {
    return (
      <div className={s.flat}>
        <div className={s.ticket}>
          <div className={s.paper}>
            <div className={s.ticketArt}>{cover}</div>
            <div className={s.stub}>
              <p><b>{art.title || "Darra"}</b>{art.when && <small>{art.when}</small>}</p>
              <i>{art.where || "Admit one"}</i>
              <svg viewBox={`0 0 ${QR_SIZE} ${QR_SIZE}`} aria-hidden="true" shapeRendering="crispEdges"><path d={QR_PATH} fill="currentColor" /></svg>
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (shape === "disc") {
    return (
      <div className={s.flat}>
        <div className={s.disc}>
          <div className={s.record} />
          <div className={s.sleeve}>{cover}</div>
        </div>
      </div>
    );
  }
  return <div className={s.flat}><div className={shape === "book" ? s.book : s.card}>{cover}</div></div>;
}
