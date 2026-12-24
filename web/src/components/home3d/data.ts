import { eventEndMs } from "@/lib/event-time";
import type { HomeData, Item, Shape } from "./types";

const BACKEND = process.env.NEXT_PUBLIC_API_BASE_URL?.replace("/api", "") || "http://localhost:8000";

interface ApiProduct {
  id: number;
  slug?: string;
  title: string;
  price: number | string;
  product_type: string;
  cover_image?: string | null;
  cover_image_url?: string | null;
  seller_name?: string | null;
  is_ticket_event?: boolean;
  ticket_tiers?: { price: number | string; is_sold_out?: boolean }[];
  event_date?: string | null;
  event_end_date?: string | null;
}

const SHAPES: Record<string, Shape> = { event: "ticket", pdf: "book", docx: "book", mp3: "disc" };

const naira = (n: number) => (n > 0 ? `₦${n.toLocaleString("en-NG")}` : "Free");

function priceLabel(p: ApiProduct): string {
  if (p.is_ticket_event && p.ticket_tiers?.length) {
    const open = p.ticket_tiers.filter((t) => !t.is_sold_out).map((t) => Number(t.price));
    if (!open.length) return "Sold out";
    const low = Math.min(...open);
    return open.length > 1 && low > 0 ? `From ${naira(low)}` : naira(low);
  }
  return naira(Number(p.price));
}

const WHEN = new Intl.DateTimeFormat("en-GB", {
  weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  hour12: true, timeZone: "Africa/Lagos",
});

function toItem(p: ApiProduct): Item {
  const raw = p.cover_image_url || p.cover_image || null;
  const date = p.event_date ? new Date(p.event_date) : null;
  return {
    id: p.id,
    href: `/products/${p.slug || p.id}`,
    title: p.title,
    seller: p.seller_name || "",
    price: priceLabel(p),
    cover: raw ? (raw.startsWith("http") ? raw : `${BACKEND}${raw}`) : null,
    shape: SHAPES[p.product_type] ?? "card",
    when: date && !Number.isNaN(date.getTime()) ? WHEN.format(date) : null,
  };
}

async function list(query: string): Promise<ApiProduct[]> {
  try {
    const res = await fetch(`${BACKEND}/api/products/?${query}`, { next: { revalidate: 120 } });
    if (!res.ok) throw new Error(`Products request failed: ${res.status}`);
    const data = await res.json();
    return Array.isArray(data) ? data : data.results ?? [];
  } catch (error) {
    // While the site is running, failing here makes Next keep serving the last
    // good page instead of caching an empty shop. A build has no last good
    // page, so there it carries on with nothing and fills in on first refresh.
    if (process.env.NEXT_PHASE === "phase-production-build") return [];
    throw error;
  }
}

export async function getHomeData(): Promise<HomeData> {
  const [events, pdf, docx, music, latest] = await Promise.all([
    list("product_type=event&page_size=24"),
    list("product_type=pdf&page_size=3"),
    list("product_type=docx&page_size=3"),
    list("product_type=mp3&page_size=3"),
    list("page_size=16"),
  ]);
  const now = Date.now();
  const over = (p: ApiProduct) => !!p.event_date && now >= eventEndMs(p.event_date, p.event_end_date);
  const soonest = (a: ApiProduct, b: ApiProduct) =>
    new Date(a.event_date ?? 0).getTime() - new Date(b.event_date ?? 0).getTime();

  return {
    events: events.filter((p) => !over(p)).sort(soonest).slice(0, 3).map(toItem),
    books: [...pdf, ...docx].slice(0, 3).map(toItem),
    music: music.map(toItem),
    latest: latest.filter((p) => !over(p)).slice(0, 10).map(toItem),
  };
}
