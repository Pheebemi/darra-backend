"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, Pencil, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { DashboardPage, Filters, Rows, Loading, Status } from "@/components/dashboard/dashboard-layout";
import { Busy, Empty, btn } from "@/components/kit";
import { Flat } from "@/components/objects/flat";
import o from "@/components/objects/objects.module.css";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth/auth-context";
import { type ApiProduct, toItem, typeLabel } from "@/lib/product";
import { cn } from "@/lib/utils";

interface Product extends ApiProduct {
  description: string;
  created_at: string;
  ticket_quantity?: number;
  is_published?: boolean;
}

const TYPES = [
  { id: "", label: "Everything" },
  { id: "pdf", label: "PDFs" },
  { id: "docx", label: "Word files" },
  { id: "mp3", label: "Audio" },
  { id: "png", label: "Images" },
  { id: "zip", label: "Zip files" },
  { id: "video", label: "Videos" },
  { id: "event", label: "Events" },
];
const isType = (p: Product, type: string) =>
  !type || (type === "event" ? p.product_type === "event" || !!p.is_ticket_event : p.product_type === type);

export default function InventoryPage() {
  const { isAuthenticated } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [publishingId, setPublishingId] = useState<number | null>(null);

  useEffect(() => {
    if (isAuthenticated) fetchProducts();
  }, [isAuthenticated]);

  const fetchProducts = async () => {
    try {
      setLoading(true);
      const response = await fetch("/api/seller/products");
      if (response.ok) {
        const data = await response.json();
        setProducts(Array.isArray(data) ? data : []);
      } else {
        toast.error("Failed to fetch products");
      }
    } catch {
      toast.error("Failed to load products");
    } finally {
      setLoading(false);
    }
  };

  const togglePublish = async (product: Product) => {
    const next = !(product.is_published ?? true);
    setPublishingId(product.id);
    // Optimistic: the toggle is a single boolean, so showing the new state
    // immediately and rolling back on failure beats a spinner on every click.
    setProducts((prev) =>
      prev.map((p) => (p.id === product.id ? { ...p, is_published: next } : p))
    );
    try {
      const res = await fetch(`/api/seller/products/${product.id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_published: next }),
      });
      if (!res.ok) throw new Error("Failed to update");
      const data = await res.json();
      setProducts((prev) =>
        prev.map((p) =>
          p.id === product.id ? { ...p, is_published: data.is_published } : p
        )
      );
      toast.success(data.is_published ? "It's on sale" : "Hidden from buyers");
    } catch {
      setProducts((prev) =>
        prev.map((p) =>
          p.id === product.id ? { ...p, is_published: !next } : p
        )
      );
      toast.error("Could not update the product");
    } finally {
      setPublishingId(null);
    }
  };

  const q = search.trim().toLowerCase();
  const shown = products.filter((p) => isType(p, type) && (!q || `${p.title} ${p.description ?? ""}`.toLowerCase().includes(q)));
  // Only offer the kinds this seller actually has.
  const types = TYPES.filter((t) => !t.id || products.some((p) => isType(p, t.id)));
  const drafts = products.filter((p) => p.is_published === false).length;

  return (
    <DashboardPage
      role="seller" title="Products"
      lead={!loading && products.length > 0 && `${products.length - drafts} on sale${drafts ? `, ${drafts} hidden` : ""}`}
      actions={<Link href="/dashboard/seller/create-event" className={btn({ size: "lg" })}><Plus /> Add a product</Link>}
    >
      {loading ? <Loading rows={5} /> : products.length === 0 ? (
        <Empty title="Put up your first product." action={<Link href="/dashboard/seller/create-event" className={btn()}><Plus /> Add a product</Link>}>
          An eBook, a song, a template, or tickets to an event.
        </Empty>
      ) : (
        <>
          <div className="mb-7 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            {types.length > 2 ? <Filters label="Kind of product" value={type} onChange={setType} options={types} /> : <span />}
            <div className="relative xl:w-80">
              <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-body" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search your products" aria-label="Search your products" className="rounded-full pl-12" />
            </div>
          </div>

          {shown.length === 0 ? (
            <Empty title="Nothing matches that." action={<button type="button" onClick={() => { setSearch(""); setType(""); }} className={btn()}>Show everything</button>} />
          ) : (
            <Rows>
              {shown.map((product) => {
                const item = toItem(product);
                const live = product.is_published !== false;
                const edit = `/dashboard/seller/create-event?edit=${product.id}`;
                return (
                  <li key={product.id} className="flex gap-4 py-6 sm:gap-7">
                    <Link href={edit} className={cn(o.slot, "h-32 w-24 shrink-0 sm:h-40 sm:w-32", !live && "opacity-50")} aria-hidden="true" tabIndex={-1}><Flat art={item} shape={item.shape} /></Link>
                    <div className="flex min-w-0 flex-1 flex-col items-start">
                      <div className="flex w-full flex-wrap items-start justify-between gap-x-6 gap-y-1">
                        <Link href={edit} className="line-clamp-2 min-w-0 flex-1 basis-56 text-xl font-bold leading-tight tracking-tight text-ink hover:text-accent-link sm:text-2xl">{product.title}</Link>
                        <p className="shrink-0 text-xl font-extrabold tabular-nums text-ink sm:text-2xl">{item.price}</p>
                      </div>
                      <p className="mt-1 text-body">
                        {[typeLabel(product.product_type), item.when, product.ticket_quantity ? `${product.ticket_quantity} tickets` : null].filter(Boolean).join(" · ")}
                      </p>
                      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                        <Status tone={live ? "good" : "wait"}>{live ? "On sale" : "Hidden"}</Status>
                        <Link href={edit} className={btn({ tone: "soft", size: "sm" })}><Pencil /> Edit</Link>
                        <button type="button" onClick={() => togglePublish(product)} disabled={publishingId === product.id} className={btn({ tone: "quiet", size: "sm" })}>
                          <Busy on={publishingId === product.id} label="Saving">{live ? <><EyeOff /> Hide</> : <><Eye /> Put on sale</>}</Busy>
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </Rows>
          )}
        </>
      )}
    </DashboardPage>
  );
}
