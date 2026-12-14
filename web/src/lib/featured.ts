"use client";
import { useEffect, useState } from "react";

export interface FeaturedProduct {
  id: number;
  slug?: string;
  title: string;
  price: number;
  product_type: string;
  cover_image?: string;
  is_ticket_event?: boolean;
  featured_label?: string;
  event_date?: string;
  event_end_date?: string;
  location?: string;
  venue_name?: string;
  ticket_tiers?: { price: number; is_sold_out?: boolean }[];
}

/** The badge text for a promoted product. Staff set it in the Django admin. */
export const featuredLabel = (p: { featured_label?: string }) => p.featured_label?.trim() || "Featured";

// One request shared by every component on the page (announcement bar, home
// spotlight...). A failed request is forgotten so the next mount can retry.
let pending: Promise<FeaturedProduct | null> | null = null;

function load(): Promise<FeaturedProduct | null> {
  if (!pending) {
    pending = fetch("/api/products?featured=1&page_size=1")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const list = Array.isArray(data) ? data : data?.results ?? [];
        return list[0] ?? null;
      })
      .catch(() => {
        pending = null;
        return null;
      });
  }
  return pending;
}

/** The staff-promoted product (a partner event), or null when there is none. */
export function useFeaturedProduct() {
  const [product, setProduct] = useState<FeaturedProduct | null>(null);
  useEffect(() => {
    let alive = true;
    load().then((p) => alive && setProduct(p));
    return () => {
      alive = false;
    };
  }, []);
  return product;
}

export const minTicketPrice = (p: FeaturedProduct): number | null => {
  if (p.is_ticket_event && p.ticket_tiers?.length) {
    const prices = p.ticket_tiers.filter((t) => !t.is_sold_out).map((t) => t.price);
    return prices.length ? Math.min(...prices) : null;
  }
  return p.price || null;
};
