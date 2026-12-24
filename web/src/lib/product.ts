import { eventEndMs } from "@/lib/event-time";
import { getImageUrl } from "@/lib/utils";

/** The object a product is shown as. "card" is for files with no better shape. */
export type Kind = "ticket" | "book" | "disc" | "card";

/** Everything needed to show a product, already formatted. */
export interface Item {
  id: number;
  href: string;
  title: string;
  seller: string;
  price: string;
  cover: string | null;
  shape: Kind;
  /** In Nigerian time, e.g. "Fri, 18 Dec, 9:00 am". */
  when: string | null;
  /** Town and state, e.g. "Jalingo, Taraba State". */
  where: string | null;
  rating: number | null;
  reviews: number;
}

export interface ApiProduct {
  id: number;
  slug?: string;
  title: string;
  price: number | string;
  product_type: string;
  cover_image?: string | null;
  cover_image_url?: string | null;
  seller_name?: string | null;
  is_ticket_event?: boolean;
  is_featured?: boolean;
  ticket_tiers?: { price: number | string; is_sold_out?: boolean }[];
  event_date?: string | null;
  event_end_date?: string | null;
  location?: string | null;
  average_rating?: number | null;
  review_count?: number;
}

const SHAPES: Record<string, Kind> = { event: "ticket", pdf: "book", docx: "book", mp3: "disc" };
export const shapeOf = (type?: string): Kind => SHAPES[(type ?? "").toLowerCase()] ?? "card";

const LABELS: Record<string, string> = {
  event: "Event", pdf: "eBook", docx: "eBook", mp3: "Audio", png: "Image", zip: "Download", video: "Video",
};
export const typeLabel = (type?: string) => LABELS[(type ?? "").toLowerCase()] ?? "Digital product";

/** "₦5,000". Prices reach us as numbers or as strings like "5000.00". */
export const naira = (amount: number | string | null | undefined) =>
  `₦${(Number(amount) || 0).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;

export const priceOrFree = (amount: number | string | null | undefined) =>
  Number(amount) > 0 ? naira(amount) : "Free";

export const isOver = (p: Pick<ApiProduct, "event_date" | "event_end_date">, now = Date.now()) =>
  !!p.event_date && now >= eventEndMs(p.event_date, p.event_end_date);

export function priceLabel(p: ApiProduct): string {
  if (isOver(p)) return "Event over";
  if (p.is_ticket_event && p.ticket_tiers?.length) {
    const open = p.ticket_tiers.filter((t) => !t.is_sold_out).map((t) => Number(t.price));
    if (!open.length) return "Sold out";
    const low = Math.min(...open);
    return open.length > 1 && low > 0 ? `From ${naira(low)}` : priceOrFree(low);
  }
  return priceOrFree(p.price);
}

const WHEN = new Intl.DateTimeFormat("en-GB", {
  weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  hour12: true, timeZone: "Africa/Lagos",
});

/** "Roadblock, Jalingo, Taraba State" becomes "Jalingo, Taraba State". */
export function place(location?: string | null): string | null {
  const parts = (location ?? "").split(",").map((x) => x.trim()).filter((x) => x && !/^nigeria$/i.test(x));
  return parts.slice(-2).join(", ") || null;
}

export function toItem(p: ApiProduct): Item {
  const date = p.event_date ? new Date(p.event_date) : null;
  return {
    id: p.id,
    href: `/products/${p.slug || p.id}`,
    title: p.title,
    seller: p.seller_name || "",
    price: priceLabel(p),
    cover: getImageUrl(p.cover_image_url || p.cover_image) || null,
    shape: shapeOf(p.product_type),
    when: date && !Number.isNaN(date.getTime()) ? WHEN.format(date) : null,
    where: place(p.location),
    rating: p.average_rating ?? null,
    reviews: p.review_count ?? 0,
  };
}

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" });
const MOMENT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" });
/** "18 Dec 2026" */
export const day = (s: string) => DAY.format(new Date(s));
/** "18 Dec, 9:04 am", always in Nigerian time. */
export const moment = (s: string) => MOMENT.format(new Date(s));

/** What to call a payment's state, and how to colour it. */
export function paymentState(status?: string | null): { label: string; tone: "good" | "wait" | "bad" | "plain" } {
  const s = (status || "pending").toLowerCase();
  if (s.includes("success") || s.includes("complete")) return { label: "Paid", tone: "good" };
  if (s.includes("pending")) return { label: "Not paid yet", tone: "wait" };
  if (s.includes("fail") || s.includes("cancel")) return { label: "Failed", tone: "bad" };
  return { label: s.charAt(0).toUpperCase() + s.slice(1), tone: "plain" };
}
