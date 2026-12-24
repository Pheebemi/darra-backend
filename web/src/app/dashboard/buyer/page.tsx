"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { DashboardPage, Loading, Rows } from "@/components/dashboard/dashboard-layout";
import { Empty, H2, btn } from "@/components/kit";
import { Flat } from "@/components/objects/flat";
import o from "@/components/objects/objects.module.css";
import { Shelves } from "@/components/objects/shelf";
import { useAuth } from "@/lib/auth/auth-context";
import { type ApiProduct, type Item, isOver, shapeOf, toItem, typeLabel } from "@/lib/product";
import { cn, getImageUrl } from "@/lib/utils";

interface LibraryItem {
  id: number;
  product: { id: number; title: string; product_type: string; cover_image_url?: string };
  event_tickets?: { id: number }[];
}

export default function BuyerDashboard() {
  const { user, isAuthenticated } = useAuth();
  const [library, setLibrary] = useState<LibraryItem[]>([]);
  const [fresh, setFresh] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isAuthenticated) return;
    (async () => {
      const [lib, prod] = await Promise.allSettled([fetch("/api/payments/library"), fetch("/api/products?page_size=8")]);
      try {
        if (lib.status === "fulfilled" && lib.value.ok) {
          const d = await lib.value.json();
          setLibrary(Array.isArray(d) ? d : d.results || []);
        } else toast.error("Couldn't load your library");
        if (prod.status === "fulfilled" && prod.value.ok) {
          const d = await prod.value.json();
          const list: ApiProduct[] = Array.isArray(d) ? d : d.results || [];
          setFresh(list.filter((p) => !isOver(p)).slice(0, 5).map(toItem));
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [isAuthenticated]);

  const name = user?.full_name?.split(" ")[0];

  return (
    <DashboardPage
      role="buyer" title={name ? `Hi, ${name}` : "Hi there"}
      actions={<Link href="/products" className={btn({ size: "lg" })}><ShoppingBag /> Browse</Link>}
    >
      {loading ? <Loading /> : library.length === 0 ? (
        <Empty title="Your library is empty." action={<Link href="/products" className={btn()}>Find something</Link>}>
          Everything you buy lands here, ready to download or show at the gate.
        </Empty>
      ) : (
        <section>
          <div className="mb-5 flex items-end justify-between gap-4">
            <H2>Your library</H2>
            <Link href="/dashboard/buyer/library" className="inline-flex min-h-11 shrink-0 items-center gap-2 font-bold text-accent-link hover:underline">All {library.length} <ArrowRight className="size-5" /></Link>
          </div>
          <Rows>
            {library.slice(0, 5).map(({ id, product, event_tickets }) => (
              <li key={id}>
                <Link href="/dashboard/buyer/library" className="group flex items-center gap-5 py-4">
                  {/* Tickets show as a plain picture here: a drawn ticket has a
                      code on it that would not open any gate. */}
                  <span className={cn(o.slot, "h-20 w-20 shrink-0")} aria-hidden="true">
                    <Flat art={{ title: product.title, cover: getImageUrl(product.cover_image_url) || null }} shape={product.product_type === "event" ? "card" : shapeOf(product.product_type)} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-xl font-bold leading-tight tracking-tight text-ink group-hover:text-accent-link">{product.title}</span>
                    <span className="mt-1 block text-body">{event_tickets?.length ? `${event_tickets.length} ${event_tickets.length === 1 ? "ticket" : "tickets"}` : typeLabel(product.product_type)}</span>
                  </span>
                  <ArrowRight className="size-6 shrink-0 text-accent-link" />
                </Link>
              </li>
            ))}
          </Rows>
        </section>
      )}

      {fresh.length > 0 && (
        <section className="mt-16">
          <H2 className="mb-9">Just added</H2>
          <Shelves items={fresh} />
        </section>
      )}
    </DashboardPage>
  );
}
