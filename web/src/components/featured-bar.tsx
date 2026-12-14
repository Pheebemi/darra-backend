"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Star } from "lucide-react";
import { featuredLabel, useFeaturedProduct } from "@/lib/featured";
import { shortCountdown, useEventPhase } from "@/lib/countdown";

/**
 * Slim announcement strip above the header on every public page, promoting the
 * staff-featured product (a partner event). It hides itself on that product's
 * own page, where it would only repeat what the visitor is already looking at.
 */
export function FeaturedBar() {
  const product = useFeaturedProduct();
  const pathname = usePathname();
  const phase = useEventPhase(product?.event_date, product?.event_end_date);
  if (!product) return null;

  const href = `/products/${product.slug || product.id}`;
  if (pathname === href) return null;

  return (
    <Link
      href={href}
      className="group flex items-center justify-center gap-2 bg-brand-500 px-4 py-2.5 text-center text-sm font-medium text-white transition-colors hover:bg-brand-600"
    >
      <Star className="h-4 w-4 shrink-0 fill-white" />
      <span className="truncate">
        <span className="font-semibold">{featuredLabel(product)}:</span> {product.title}
      </span>
      {phase?.kind === "upcoming" && (
        <span className="shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 font-semibold tabular-nums" aria-label="Time until it starts">
          {shortCountdown(phase)}
        </span>
      )}
      {phase?.kind === "live" && <span className="shrink-0 font-semibold">Happening now</span>}
      <span className="hidden shrink-0 items-center gap-1 font-semibold sm:inline-flex">
        {product.is_ticket_event ? "Get your ticket" : "View"}
        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}
