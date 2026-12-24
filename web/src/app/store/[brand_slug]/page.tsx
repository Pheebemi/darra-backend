"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Band, Empty, H2, Title, btn, gutter, richText } from "@/components/kit";
import { Shelves, ShelvesLoading } from "@/components/objects/shelf";
import { StarRating } from "@/components/star-rating";
import { type ApiProduct, toItem } from "@/lib/product";
import { cn, getImageUrl } from "@/lib/utils";

interface StoreData {
  id: number;
  full_name: string;
  brand_name: string;
  brand_slug: string;
  about: string | null;
  open_time: string | null;
  close_time: string | null;
  store_active: boolean;
  banner_url: string | null;
  products: ApiProduct[];
  average_rating?: number | null;
  review_count?: number;
}

/** "14:30:00" becomes "2:30 pm". */
const clock = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return Number.isNaN(h) ? t : `${h % 12 || 12}:${String(m || 0).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

export default function PublicStorePage() {
  const slug = useParams()?.brand_slug as string;
  const [store, setStore] = useState<StoreData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    fetch(`/api/store/${slug}`)
      .then((res) => (res.ok ? res.json() : null))
      .then(setStore)
      .catch(() => setStore(null))
      .finally(() => setLoading(false));
  }, [slug]);

  if (loading) {
    return (
      <>
        <Band tone="navy" className="pb-14"><div className="h-28 w-2/3 animate-pulse rounded-[28px] bg-white/15 sm:h-40" /></Band>
        <div className={cn("py-12", gutter)}><ShelvesLoading /></div>
      </>
    );
  }

  if (!store) {
    return (
      <Band tone="navy" className="flex min-h-[80svh] flex-col justify-center pb-20">
        <Title>No store here.</Title>
        <p className="mt-5 max-w-md text-xl text-brand-200">The link may be wrong, or the seller has closed this store.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/stores" className={btn({ tone: "white", size: "lg" })}>See all stores</Link>
          <Link href="/products" className={btn({ tone: "line", size: "lg" })}>Browse products</Link>
        </div>
      </Band>
    );
  }

  const banner = getImageUrl(store.banner_url);

  return (
    <>
      <Band tone="navy" className="relative isolate flex min-h-[62svh] flex-col justify-end overflow-hidden pb-10 sm:pb-14">
        {banner && (
          <>
            <img src={banner} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover" />
            {/* Keeps the name readable over whatever the seller uploaded. */}
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-brand-950 via-brand-950/75 to-brand-950/40" />
          </>
        )}
        <Title>{store.brand_name}</Title>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 text-lg font-medium">
          <span className={cn("rounded-full px-4 py-1.5 font-bold", store.store_active ? "bg-white text-ink-dark" : "bg-white/20")}>
            {store.store_active ? "Open" : "Closed"}
          </span>
          {store.open_time && store.close_time && <span>{clock(store.open_time)} to {clock(store.close_time)}</span>}
          <span>Run by {store.full_name}</span>
          {!!store.review_count && store.average_rating != null && (
            <span className="inline-flex items-center gap-2"><StarRating value={store.average_rating} /> {store.average_rating.toFixed(1)} ({store.review_count})</span>
          )}
        </div>
      </Band>

      {store.about && (
        <section className={cn("bg-surface py-10 sm:py-14", gutter)}>
          <div className={cn("max-w-[68ch] sm:text-xl", richText)} dangerouslySetInnerHTML={{ __html: store.about }} />
        </section>
      )}

      <section className={cn("py-12 sm:py-16", gutter)}>
        {store.products.length === 0 ? (
          <Empty title="Nothing on the shelf yet." action={<Link href="/products" className={btn()}>Browse other products</Link>}>
            {store.brand_name} has not listed anything so far.
          </Empty>
        ) : (
          <>
            <H2 className="mb-10">{store.products.length} {store.products.length === 1 ? "product" : "products"}</H2>
            <Shelves items={store.products.map((p) => ({ ...toItem(p), seller: "" }))} />
          </>
        )}
      </section>
    </>
  );
}
