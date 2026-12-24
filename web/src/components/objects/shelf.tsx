import Link from "next/link";
import { StarRating } from "@/components/star-rating";
import { cn } from "@/lib/utils";
import { Flat } from "./flat";
import s from "./objects.module.css";
import type { Art, Item, Kind } from "./types";

function Caption({ item }: { item: Item }) {
  return (
    <>
      <p className="mt-9 line-clamp-2 text-lg font-bold leading-tight tracking-tight text-ink">{item.title}</p>
      {item.seller && <p className="mt-1 truncate text-body">{item.seller}</p>}
      {item.when && item.price !== "Event over" && <p className="mt-1 truncate text-body">{item.when}</p>}
      {item.reviews > 0 && item.rating !== null && (
        <p className="mt-1.5 flex items-center gap-1.5 text-sm text-body">
          <StarRating value={item.rating} size="sm" /> {item.rating.toFixed(1)} ({item.reviews})
        </p>
      )}
      <p className="mt-1.5 font-bold tabular-nums text-ink">{item.price}</p>
    </>
  );
}

/** One object standing on a shelf, with anything at all underneath it. */
export function Stand({ art, shape, children }: { art: Art; shape: Kind; children: React.ReactNode }) {
  return (
    <li className={cn(s.stand, "flex flex-col")}>
      <div className={s.slot}><Flat art={art} shape={shape} /></div>
      {children}
    </li>
  );
}
export const shelves = s.shelves;

/** Products standing on shelves, wrapping onto as many as they need. */
export function Shelves({ items, className }: { items: Item[]; className?: string }) {
  return (
    <ul className={cn(s.shelves, className)}>
      {items.map((item) => (
        <li key={item.id} className={s.stand}>
          <Link href={item.href} className="block">
            <div className={s.slot}><Flat art={item} shape={item.shape} /></div>
            <Caption item={item} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** One shelf that scrolls sideways. */
export function ShelfRow({ items, label }: { items: Item[]; label: string }) {
  return (
    <ul className={s.row} tabIndex={0} aria-label={label}>
      {items.map((item) => (
        <li key={item.id} className={s.item} data-shape={item.shape}>
          <Link href={item.href} className="block">
            <div className={s.slot}><Flat art={item} shape={item.shape} /></div>
            <Caption item={item} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Empty shelves while products load, so the page does not jump. */
export function ShelvesLoading({ count = 8 }: { count?: number }) {
  return (
    <div className={s.shelves} aria-busy="true" aria-label="Loading products">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={s.stand}>
          <div className={s.slot}><div className="h-3/4 w-3/5 animate-pulse rounded-lg bg-brand-softer" /></div>
          <div className="mt-9 h-5 w-4/5 animate-pulse rounded bg-brand-softer" />
          <div className="mt-2 h-4 w-1/2 animate-pulse rounded bg-brand-softer" />
        </div>
      ))}
    </div>
  );
}
