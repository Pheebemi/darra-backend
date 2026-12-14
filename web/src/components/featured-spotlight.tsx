"use client";
import Link from "next/link";
import { ArrowRight, Calendar, MapPin, Star } from "lucide-react";
import { SafeImage } from "@/components/safe-image";
import { featuredLabel, minTicketPrice, useFeaturedProduct } from "@/lib/featured";
import { pad2, useEventPhase } from "@/lib/countdown";

const fmtDate = (s?: string) =>
  s ? new Date(s).toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : null;

/** Large promo card at the top of the home page for the staff-featured product. */
export function FeaturedSpotlight() {
  const product = useFeaturedProduct();
  const phase = useEventPhase(product?.event_date, product?.event_end_date);
  if (!product) return null;

  const price = minTicketPrice(product);
  const date = fmtDate(product.event_date);
  const place = product.venue_name || product.location;

  return (
    <section className="mx-auto max-w-7xl px-5 pt-6 sm:px-16 sm:pt-10">
      <Link
        href={`/products/${product.slug || product.id}`}
        className="group grid overflow-hidden rounded-3xl bg-ink-dark text-white shadow-xl transition-shadow hover:shadow-2xl sm:grid-cols-2"
      >
        <div className="relative h-56 sm:h-auto sm:min-h-[320px]">
          {product.cover_image && (
            <SafeImage
              src={product.cover_image}
              alt={product.title}
              fill
              className="object-cover transition-transform duration-500 group-hover:scale-105"
            />
          )}
        </div>
        <div className="flex flex-col justify-center gap-4 p-6 sm:p-10">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-brand-500 px-3 py-1 text-xs font-semibold uppercase tracking-wider">
            <Star className="h-3.5 w-3.5 fill-white" />
            {featuredLabel(product)}
          </span>
          <h2 className="text-3xl font-semibold leading-tight sm:text-4xl">{product.title}</h2>
          <div className="flex flex-col gap-2 text-brand-100">
            {date && (
              <span className="inline-flex items-center gap-2">
                <Calendar className="h-4 w-4 shrink-0" /> {date}
              </span>
            )}
            {place && (
              <span className="inline-flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0" /> {place}
              </span>
            )}
          </div>
          {phase?.kind === "upcoming" && (
            <div role="timer" aria-label="Time until it starts" className="flex items-end gap-2">
              {([["days", phase.days], ["hrs", phase.hours], ["min", phase.minutes], ["sec", phase.seconds]] as const).map(([label, v]) => (
                <span key={label} className="flex min-w-14 flex-col items-center rounded-xl bg-white/10 px-2 py-2">
                  <span className="text-2xl font-bold tabular-nums leading-none sm:text-3xl">{pad2(v)}</span>
                  <span className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-brand-100">{label}</span>
                </span>
              ))}
            </div>
          )}
          {phase?.kind === "live" && (
            <span className="inline-flex w-fit items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#00B42A]" /> Happening now
            </span>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-semibold text-ink-dark transition-colors group-hover:bg-brand-100">
              {product.is_ticket_event ? "Get your ticket" : "View"} <ArrowRight className="h-4 w-4" />
            </span>
            {price !== null && (
              <span className="text-lg font-semibold">
                {product.is_ticket_event ? "From " : ""}₦{price.toLocaleString()}
              </span>
            )}
          </div>
        </div>
      </Link>
    </section>
  );
}
