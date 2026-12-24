import { type ApiProduct, type Item, isOver, toItem } from "@/lib/product";

const BACKEND = process.env.NEXT_PUBLIC_API_BASE_URL?.replace("/api", "") || "http://localhost:8000";

// The partner event the hero ticket shows until another event goes on sale.
// It has its own simple cover, because the event's flyer is too busy at this size.
const SHOWCASE = {
  slug: "taraba-social-media-festival",
  title: "TASOMFEST",
  cover: "/tasomfest/ticket-cover.jpg",
};

export interface HomeData {
  events: Item[];
  /** Worn by the ticket in the hero while no event is on sale. */
  showcase: Item | null;
  books: Item[];
  music: Item[];
  latest: Item[];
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

// A partner event promoted in the Django admin leads, then whatever is soonest.
const order = (a: ApiProduct, b: ApiProduct) =>
  Number(!!b.is_featured) - Number(!!a.is_featured) ||
  new Date(a.event_date ?? 0).getTime() - new Date(b.event_date ?? 0).getTime();

export async function getHomeData(): Promise<HomeData> {
  const [events, pdf, docx, music, latest] = await Promise.all([
    list("product_type=event&page_size=24"),
    list("product_type=pdf&page_size=3"),
    list("product_type=docx&page_size=3"),
    list("product_type=mp3&page_size=3"),
    list("page_size=16"),
  ]);
  const partner = events.find((p) => p.slug === SHOWCASE.slug);

  return {
    showcase: partner ? { ...toItem(partner), title: SHOWCASE.title, cover: SHOWCASE.cover, when: null } : null,
    events: events.filter((p) => !isOver(p)).sort(order).slice(0, 3).map(toItem),
    books: [...pdf, ...docx].slice(0, 3).map(toItem),
    music: music.map(toItem),
    latest: latest.filter((p) => !isOver(p)).slice(0, 10).map(toItem),
  };
}
