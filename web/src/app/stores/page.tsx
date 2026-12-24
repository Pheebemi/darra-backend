"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { Band, Busy, Empty, Title, btn, gutter } from "@/components/kit";
import { StarRating } from "@/components/star-rating";
import { cn } from "@/lib/utils";

interface StoreItem {
  brand_name: string;
  brand_slug: string;
  about: string | null;
  product_count: number;
  average_rating?: number | null;
  review_count?: number;
}

// The store "about" is saved as HTML by the rich-text editor. In this list we
// only want a short plain-text preview, so strip the tags and collapse
// whitespace and entities rather than dumping raw markup on screen.
function stripHtml(html: string | null): string {
  if (!html) return "";
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}

const PAGE_SIZE = 24;

export default function AllStoresPage() {
  const [stores, setStores] = useState<StoreItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [total, setTotal] = useState(0);

  // Search runs on the server: with paging, filtering in the browser would
  // only search the stores already loaded. Debounced so typing doesn't fire a
  // request per keystroke.
  useEffect(() => {
    let stale = false;
    const t = setTimeout(() => load(1, () => stale), 300);
    return () => { stale = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const load = async (target: number, isStale = () => false) => {
    const first = target === 1;
    (first ? setLoading : setLoadingMore)(true);
    try {
      const params = new URLSearchParams({ page: String(target), page_size: String(PAGE_SIZE) });
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`/api/stores?${params}`);
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      if (isStale()) return;

      // Tolerate an unpaginated response in case an older backend is live.
      const results: StoreItem[] = Array.isArray(data) ? data : data.results || [];
      const meta = Array.isArray(data) ? null : data.pagination;
      setStores((was) => (first ? results : [...was, ...results]));
      setPage(target);
      setHasNext(meta?.has_next ?? false);
      setTotal(meta?.total_items ?? results.length);
    } catch {
      if (!isStale() && first) { setStores([]); setTotal(0); setHasNext(false); }
    } finally {
      if (!isStale()) (first ? setLoading : setLoadingMore)(false);
    }
  };

  return (
    <>
      <Band tone="navy" className="pb-10 sm:pb-14">
        <Title>Stores</Title>
        <div className="relative mt-7 max-w-3xl">
          <label htmlFor="store-search" className="sr-only">Search stores</label>
          <Search className="pointer-events-none absolute left-6 top-1/2 size-6 -translate-y-1/2 text-ink-dark" />
          <input
            id="store-search" value={search} onChange={(e) => setSearch(e.target.value)} enterKeyHint="search" autoComplete="off"
            placeholder="Find a store"
            className="h-16 w-full rounded-full bg-white pl-16 pr-6 text-lg font-medium text-ink-dark outline-none placeholder:text-[#4B5563] focus-visible:ring-4 focus-visible:ring-brand-300 sm:h-[72px] sm:text-xl"
          />
        </div>
      </Band>

      <div className={cn("py-10 sm:py-14", gutter)}>
        {loading ? (
          <div aria-busy="true" aria-label="Loading stores">
            {[1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="my-3 h-24 animate-pulse rounded-[20px] bg-brand-softer" />)}
          </div>
        ) : stores.length === 0 ? (
          <Empty title="No store by that name." action={<button type="button" onClick={() => setSearch("")} className={btn()}>Show all stores</button>}>
            Check the spelling, or try part of the name.
          </Empty>
        ) : (
          <>
            <p className="mb-6 text-lg text-body">{total} {total === 1 ? "store" : "stores"}</p>
            <ul className="border-t-2 border-line-strong">
              {stores.map((store) => {
                const about = stripHtml(store.about);
                return (
                  <li key={store.brand_slug} className="border-b-2 border-line-strong">
                    <Link href={`/store/${store.brand_slug}`} className="group flex items-center gap-x-8 gap-y-2 py-6 transition-colors sm:py-7">
                      <div className="min-w-0 flex-1 transition-transform duration-300 ease-out group-hover:translate-x-3">
                        <h2 className="text-2xl font-extrabold leading-[1.05] tracking-[-0.04em] text-ink [overflow-wrap:anywhere] group-hover:text-accent-link sm:text-5xl">{store.brand_name}</h2>
                        {about && <p className="mt-2 line-clamp-2 max-w-2xl text-body sm:text-lg">{about}</p>}
                        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-bold text-body">
                          <span>{store.product_count} {store.product_count === 1 ? "product" : "products"}</span>
                          {!!store.review_count && store.average_rating != null && (
                            <span className="inline-flex items-center gap-1.5"><StarRating value={store.average_rating} /> {store.average_rating.toFixed(1)} ({store.review_count})</span>
                          )}
                        </p>
                      </div>
                      <ArrowRight className="size-7 shrink-0 text-accent-link sm:size-10" />
                    </Link>
                  </li>
                );
              })}
            </ul>
            {hasNext && (
              <div className="mt-12 flex justify-center">
                <button type="button" onClick={() => load(page + 1)} disabled={loadingMore} className={btn({ size: "lg" })}>
                  <Busy on={loadingMore} label="Loading">Show more ({total - stores.length} left)</Busy>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
