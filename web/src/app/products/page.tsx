"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { toast } from "sonner";
import { Band, Busy, Empty, Title, btn, gutter } from "@/components/kit";
import { Shelves, ShelvesLoading } from "@/components/objects/shelf";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type ApiProduct, type Item, toItem } from "@/lib/product";
import { cn } from "@/lib/utils";

// These ids must be real Product.product_type values, since the server
// filters on them.
const CATEGORIES = [
  { id: "all", label: "Everything" },
  { id: "pdf", label: "eBooks" },
  { id: "docx", label: "Word files" },
  { id: "mp3", label: "Audio" },
  { id: "event", label: "Events" },
];

const PAGE_SIZE = 24;

// ?type=event opens the page on that category, so other pages can link to it.
const typeFrom = (value: string | null) => (CATEGORIES.some((c) => c.id === value) ? value! : "all");

function ProductsContent() {
  const params = useSearchParams();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState(params.get("search") || "");
  const [category, setCategory] = useState(() => typeFrom(params.get("type")));
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [total, setTotal] = useState(0);

  // The nav's search box and links lead back to this same page, so follow the
  // address whenever it changes, not just the first time.
  useEffect(() => {
    setSearch(params.get("search") || "");
    setCategory(typeFrom(params.get("type")));
  }, [params]);

  // Search, category and sort are all applied by the server. With paging the
  // browser only holds one page, so filtering or sorting here would only
  // affect that page. Debounced so typing doesn't fire a request per key.
  useEffect(() => {
    let stale = false;
    const t = setTimeout(() => load(1, () => stale), 300);
    return () => { stale = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, category, sort]);

  const load = async (target: number, isStale = () => false) => {
    const first = target === 1;
    (first ? setLoading : setLoadingMore)(true);
    try {
      const q = new URLSearchParams({ page: String(target), page_size: String(PAGE_SIZE), ordering: sort });
      if (search.trim()) q.set("search", search.trim());
      if (category !== "all") q.set("product_type", category);

      const res = await fetch(`/api/products?${q}`);
      if (!res.ok) throw new Error("Could not load products");
      const data = await res.json();
      if (isStale()) return;

      // Tolerate an unpaginated response in case an older backend is live.
      const results: ApiProduct[] = Array.isArray(data) ? data : data.results || [];
      const meta = Array.isArray(data) ? null : data.pagination;
      setItems((was) => (first ? results.map(toItem) : [...was, ...results.map(toItem)]));
      setPage(target);
      setHasNext(meta?.has_next ?? false);
      setTotal(meta?.total_items ?? results.length);
    } catch (e) {
      if (isStale()) return;
      toast.error(e instanceof Error ? e.message : "Could not load products");
      if (first) { setItems([]); setTotal(0); setHasNext(false); }
    } finally {
      if (!isStale()) (first ? setLoading : setLoadingMore)(false);
    }
  };

  const clear = () => { setSearch(""); setCategory("all"); };

  return (
    <>
      <Band className="pb-8 sm:pb-10">
        <Title>Browse</Title>
        <div className="relative mt-7 max-w-3xl">
          <label htmlFor="browse-search" className="sr-only">Search products</label>
          <Search className="pointer-events-none absolute left-6 top-1/2 size-6 -translate-y-1/2 text-ink-dark" />
          <input
            id="browse-search" value={search} onChange={(e) => setSearch(e.target.value)} enterKeyHint="search" autoComplete="off"
            placeholder="Search by name or seller"
            className="h-16 w-full rounded-full bg-white pl-16 pr-16 text-lg font-medium text-ink-dark outline-none placeholder:text-[#4B5563] focus-visible:ring-4 focus-visible:ring-brand-300 sm:h-[72px] sm:text-xl"
          />
          {search && (
            <button type="button" onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-ink-dark hover:bg-brand-100">
              <X className="size-5" />
            </button>
          )}
        </div>
        <div role="tablist" aria-label="Category" className="-mx-5 mt-7 flex gap-1 overflow-x-auto px-5 [scrollbar-width:none] sm:mx-0 sm:px-0">
          {CATEGORIES.map((c) => (
            <button
              key={c.id} type="button" role="tab" aria-selected={category === c.id} onClick={() => setCategory(c.id)}
              className={cn(btn({ tone: category === c.id ? "white" : "line", size: "md" }), category !== c.id && "shadow-none")}
            >
              {c.label}
            </button>
          ))}
        </div>
      </Band>

      <div className={cn("py-8 sm:py-12", gutter)}>
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3 sm:mb-10">
          <p className="text-lg text-body" aria-live="polite">
            {loading ? "Looking…" : `${total} ${total === 1 ? "product" : "products"}${search.trim() ? ` for “${search.trim()}”` : ""}`}
          </p>
          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger aria-label="Sort by" className="font-bold"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest first</SelectItem>
              <SelectItem value="price_asc">Cheapest first</SelectItem>
              <SelectItem value="price_desc">Most expensive first</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {loading ? (
          <ShelvesLoading />
        ) : items.length === 0 ? (
          <Empty
            title={search.trim() ? "Nothing matches that." : "Nothing here yet."}
            action={(search || category !== "all") && <button type="button" onClick={clear} className={btn()}>Show everything</button>}
          >
            {search.trim() ? "Try fewer words, or the seller's name." : "Nobody has listed one of these yet."}
          </Empty>
        ) : (
          <>
            <Shelves items={items} />
            {hasNext && (
              <div className="mt-14 flex justify-center">
                <button type="button" onClick={() => load(page + 1)} disabled={loadingMore} className={btn({ size: "lg" })}>
                  <Busy on={loadingMore} label="Loading">Show more ({total - items.length} left)</Busy>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh]" />}>
      <ProductsContent />
    </Suspense>
  );
}
