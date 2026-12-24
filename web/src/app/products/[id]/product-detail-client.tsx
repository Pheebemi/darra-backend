"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Minus, Plus, Share2, ShoppingCart, Ticket } from "lucide-react";
import { toast } from "sonner";
import { Band, H2, Title, btn, gutter, richText, type BandTone } from "@/components/kit";
import { Flat } from "@/components/objects/flat";
import o from "@/components/objects/objects.module.css";
import type { Art } from "@/components/objects/types";
import { useStage } from "@/components/objects/use-stage";
import { ProductReviews } from "@/components/product-reviews";
import { StarRating } from "@/components/star-rating";
import { useAuth } from "@/lib/auth/auth-context";
import { useCart } from "@/lib/cart/cart-context";
import { useEventPhase } from "@/lib/countdown";
import { type ApiProduct, type Kind, naira, priceOrFree, toItem, typeLabel } from "@/lib/product";
import { cn } from "@/lib/utils";
import { CountdownBand } from "./countdown-band";

interface TicketTier {
  id: number;
  name: string;
  price: number;
  quantity_available: number;
  remaining_quantity: number;
  description?: string;
  is_sold_out: boolean;
  display_name?: string;
}

export interface Product extends Omit<ApiProduct, "ticket_tiers" | "price"> {
  description: string;
  description_html?: string;
  price: number;
  cover_image?: string;
  event_date?: string;
  event_end_date?: string;
  venue_name?: string;
  location?: string;
  latitude?: number | string | null;
  longitude?: number | string | null;
  speakers?: string;
  ticket_tiers?: TicketTier[];
  seller_name: string;
  seller_id: number;
  featured_label?: string;
}

const TONE: Record<Kind, BandTone> = { ticket: "blue", book: "navy", disc: "sky", card: "blue" };

// Always Nigerian time: the event happens there, wherever the visitor is.
const LAGOS = { timeZone: "Africa/Lagos" } as const;
const day = (s: string) => new Date(s).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", ...LAGOS });
const clock = (s: string) => new Date(s).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, ...LAGOS });

function useMap(product: Product) {
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const { latitude, longitude, location, venue_name } = product;
  useEffect(() => {
    // Prefer the seller's own confirmed pin, set when they picked a
    // suggestion in the location autocomplete: exact, and needs no lookup.
    if (latitude != null && longitude != null) {
      setCoords({ lat: Number(latitude), lon: Number(longitude) });
      return;
    }
    // Events created before the autocomplete existed only stored free text,
    // so make a best effort at finding it.
    const query = [venue_name, location].filter(Boolean).join(", ");
    if (!query) return;
    fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`, {
      headers: { "Accept-Language": "en" },
    })
      .then((r) => r.json())
      .then((data) => { if (data?.[0]) setCoords({ lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon) }); })
      .catch(() => {});
  }, [latitude, longitude, location, venue_name]);
  return coords;
}

/** True once `ref` has scrolled out of view, for the phone's buy bar. */
function useGone(ref: React.RefObject<HTMLElement | null>) {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const watch = new IntersectionObserver(([e]) => setGone(!e.isIntersecting && e.boundingClientRect.top < 0));
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [ref]);
  return gone;
}

function Stepper({ value, max, label, onChange }: { value: number; max: number; label: string; onChange: (d: number) => void }) {
  return (
    <div className="flex items-center gap-1">
      <button type="button" aria-label={`One fewer ${label}`} disabled={value === 0} onClick={() => onChange(-1)} className={btn({ tone: "soft", size: "icon" })}><Minus /></button>
      <span className="w-10 text-center text-xl font-extrabold tabular-nums text-ink" aria-live="polite">{value}</span>
      <button type="button" aria-label={`One more ${label}`} disabled={value >= max} onClick={() => onChange(1)} className={btn({ tone: "soft", size: "icon" })}><Plus /></button>
    </div>
  );
}

export default function ProductDetailClient({ product }: { product: Product }) {
  const router = useRouter();
  const { user } = useAuth();
  const { addItem } = useCart();
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [added, setAdded] = useState(false);

  const item = useMemo(() => toItem(product), [product]);
  const isEvent = product.product_type === "event";
  const tiers = product.ticket_tiers ?? [];
  const hasTiers = !!product.is_ticket_event && tiers.length > 0;
  const soldOut = !!product.is_ticket_event && tiers.every((t) => t.is_sold_out);
  const phase = useEventPhase(product.event_date, product.event_end_date);
  const over = phase?.kind === "ended";

  const art: Art = useMemo(() => ({ title: item.title, seller: item.seller, when: item.when, where: item.where, cover: item.cover }), [item]);
  const { root, canvas, off, grab } = useStage(useMemo(() => ({ [item.shape]: { shop: art } }), [item.shape, art]));

  const buyRef = useRef<HTMLDivElement>(null);
  const ticketsRef = useRef<HTMLElement>(null);
  const showBar = useGone(buyRef);
  const pastTickets = useGone(ticketsRef);
  const coords = useMap(product);

  const lowest = hasTiers ? Math.min(...(tiers.some((t) => !t.is_sold_out) ? tiers.filter((t) => !t.is_sold_out) : tiers).map((t) => Number(t.price))) : Number(product.price);
  const price = `${hasTiers && tiers.length > 1 ? "From " : ""}${priceOrFree(lowest)}`;
  const count = Object.values(picked).reduce((n, q) => n + q, 0);
  const total = Object.entries(picked).reduce((sum, [id, q]) => sum + Number(tiers.find((t) => t.id === Number(id))?.price ?? 0) * q, 0);

  const cartProduct = {
    id: product.id, title: product.title, price: Number(product.price), cover_image: product.cover_image,
    product_type: product.product_type, is_ticket_event: product.is_ticket_event,
  };
  const isOwn = () => {
    if (product.seller_id !== user?.id) return false;
    toast.error("You cannot add your own product to the cart.");
    return true;
  };

  const buy = () => {
    if (isOwn()) return;
    if (hasTiers) {
      ticketsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    addItem(product.id, undefined, 1, cartProduct, undefined);
    setAdded(true);
    toast.success("Added to cart!");
  };

  const pick = (tier: TicketTier, delta: number) => {
    setAdded(false);
    setPicked((was) => {
      const next = Math.max(0, Math.min(tier.remaining_quantity, (was[tier.id] || 0) + delta));
      const { [tier.id]: _, ...rest } = was;
      return next ? { ...rest, [tier.id]: next } : rest;
    });
  };

  const addTickets = () => {
    if (isOwn()) return;
    if (!count) { toast.error("Pick at least one ticket first."); return; }
    for (const tier of tiers) {
      const q = picked[tier.id];
      if (q) addItem(product.id, tier.id, q, cartProduct, { id: tier.id, name: tier.display_name || tier.name, price: Number(tier.price) });
    }
    setPicked({});
    setAdded(true);
    toast.success("Added to cart!");
  };

  const share = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try { await navigator.share({ title: product.title, text: `Check out ${product.title} on Darra`, url }); } catch { /* user cancelled */ }
    } else if (navigator.clipboard) {
      try { await navigator.clipboard.writeText(url); toast.success("Link copied"); } catch { /* blocked */ }
    }
  };

  const speakers = (product.speakers ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  const venue = [product.venue_name, product.location].filter(Boolean).join(", ");
  const buyLabel = over ? "Event over" : soldOut ? "Sold out" : hasTiers ? "Get tickets" : "Add to cart";
  const blocked = over || soldOut;
  const BuyIcon = isEvent ? Ticket : ShoppingCart;

  return (
    <div ref={root}>
      <canvas ref={canvas} className={o.canvas} aria-hidden="true" hidden={off} />

      <Band tone={TONE[item.shape]} className="grid min-h-svh grid-rows-[auto_1fr] pb-10 sm:pb-14 lg:pb-16">
        <div className="relative z-20 flex items-center justify-between gap-3">
          <button type="button" onClick={() => router.back()} className={cn(btn({ tone: "line", size: "sm" }))}><ArrowLeft /> Back</button>
          <button type="button" onClick={share} className={cn(btn({ tone: "line", size: "sm" }))}><Share2 /> Share</button>
        </div>
        <div className="grid grid-cols-1 items-center gap-x-[5vw] gap-y-2 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
          <div className={cn(o.slot, o.drag, "h-[36svh] min-h-56 lg:order-2 lg:h-[68svh]")} data-slot3d={`${item.shape}:main`} {...grab[item.shape]}>
            <Flat art={art} shape={item.shape} eager />
          </div>
          <div className="min-w-0">
            {product.is_featured && (
              <p className="relative z-20 mb-4 inline-block rounded-full bg-white px-4 py-1.5 font-bold text-ink-dark">{product.featured_label?.trim() || "Featured"}</p>
            )}
            <Title>{product.title}</Title>
            <div className="relative z-20">
              <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-lg font-medium">
                <span>{typeLabel(product.product_type)} by {product.seller_name}</span>
                {item.reviews > 0 && item.rating !== null && (
                  <span className="inline-flex items-center gap-2"><StarRating value={item.rating} /> {item.rating.toFixed(1)} ({item.reviews})</span>
                )}
              </p>
              {isEvent && product.event_date && (
                <p className="mt-2 text-lg font-medium">{day(product.event_date)}, {clock(product.event_date)}{item.where && ` · ${item.where}`}</p>
              )}
              <div ref={buyRef} className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
                <p className="text-4xl font-extrabold tracking-[-0.04em] tabular-nums sm:text-5xl">{price}</p>
                <div className="flex flex-wrap gap-3">
                  <button type="button" onClick={buy} disabled={blocked} className={btn({ tone: "white", size: "lg" })}><BuyIcon /> {buyLabel}</button>
                  {added && <Link href="/cart" className={btn({ tone: "line", size: "lg" })}>Go to cart</Link>}
                </div>
              </div>
            </div>
          </div>
        </div>
      </Band>

      {isEvent && product.event_date && (
        <CountdownBand start={product.event_date} end={product.event_end_date} line={`${day(product.event_date)}, ${clock(product.event_date)}`} />
      )}

      {hasTiers && !over && (
        <section ref={ticketsRef} id="tickets" className={cn("scroll-mt-20 py-14 sm:py-20", gutter)}>
          <H2>Tickets</H2>
          <ul className="mt-8 border-t-2 border-line-strong">
            {tiers.map((tier) => {
              const name = tier.display_name || tier.name;
              return (
                <li key={tier.id} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-b-2 border-line-strong py-6">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className={cn("text-xl font-bold leading-tight tracking-tight sm:text-2xl", tier.is_sold_out ? "text-subtle line-through" : "text-ink")}>{name}</p>
                    {tier.description && <p className="mt-1 max-w-xl text-body">{tier.description}</p>}
                    <p className="mt-1 text-body">{tier.is_sold_out ? "Sold out" : `${tier.remaining_quantity} left`}</p>
                  </div>
                  <p className="text-2xl font-extrabold tracking-tight tabular-nums text-ink sm:text-3xl">{priceOrFree(tier.price)}</p>
                  {!tier.is_sold_out && <Stepper value={picked[tier.id] || 0} max={tier.remaining_quantity} label={name} onChange={(d) => pick(tier, d)} />}
                </li>
              );
            })}
          </ul>
          <div className="mt-8 flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
            <p className="text-lg text-body">
              {count ? <>{count} {count === 1 ? "ticket" : "tickets"}, <span className="text-2xl font-extrabold tabular-nums text-ink">{naira(total)}</span></> : "Pick how many you want of each."}
            </p>
            <div className="flex flex-wrap gap-3">
              {added && <Link href="/cart" className={btn({ tone: "soft", size: "lg" })}>Go to cart</Link>}
              <button type="button" onClick={addTickets} disabled={!count} className={btn({ size: "lg" })}><ShoppingCart /> Add to cart</button>
            </div>
          </div>
        </section>
      )}

      <section className={cn("grid grid-cols-1 gap-x-[6vw] gap-y-14 bg-surface py-14 sm:py-20 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]", gutter)}>
        <div>
          <H2 className="mb-6">{isEvent ? "About the event" : "What you get"}</H2>
          {product.description_html
            ? <div className={cn("max-w-[68ch]", richText)} dangerouslySetInnerHTML={{ __html: product.description_html }} />
            : <p className="max-w-[68ch] whitespace-pre-wrap text-[1.0625rem] leading-relaxed text-body">{product.description || "The seller has not added a description yet."}</p>}
          {speakers.length > 0 && (
            <>
              <h3 className="mb-4 mt-12 text-2xl font-extrabold tracking-[-0.03em] text-ink">Speakers</h3>
              <ul className="flex flex-wrap gap-2.5">
                {speakers.map((s, i) => <li key={i} className="rounded-full bg-brand-softer px-5 py-2.5 text-lg font-bold text-ink">{s}</li>)}
              </ul>
            </>
          )}
        </div>

        <aside className="space-y-10">
          {isEvent && venue && (
            <div>
              <h3 className="text-2xl font-extrabold tracking-[-0.03em] text-ink">Where</h3>
              <p className="mt-3 text-lg font-bold text-ink">{product.venue_name}</p>
              <p className="text-lg text-body">{product.location}</p>
              {coords && (
                <iframe
                  title="Map of the venue" loading="lazy" className="mt-5 h-64 w-full rounded-[20px]"
                  src={`https://www.openstreetmap.org/export/embed.html?bbox=${coords.lon - 0.01},${coords.lat - 0.01},${coords.lon + 0.01},${coords.lat + 0.01}&layer=mapnik&marker=${coords.lat},${coords.lon}`}
                />
              )}
              <a
                href={coords
                  ? `https://www.openstreetmap.org/?mlat=${coords.lat}&mlon=${coords.lon}#map=15/${coords.lat}/${coords.lon}`
                  : `https://www.openstreetmap.org/search?query=${encodeURIComponent(venue)}`}
                target="_blank" rel="noopener noreferrer" className={cn(btn({ tone: "soft", size: "sm" }), "mt-4")}
              >
                Open the map <ExternalLink />
              </a>
            </div>
          )}
          <div>
            <h3 className="text-2xl font-extrabold tracking-[-0.03em] text-ink">{isEvent ? "How it works" : "After you pay"}</h3>
            <ul className="mt-3 space-y-3 text-lg leading-snug text-body">
              {(isEvent
                ? ["Your QR ticket goes to your email and your library.", "Show it at the gate. Each ticket is scanned once.", "Payment is handled by Flutterwave."]
                : ["It goes straight into your library.", "Download it whenever you need it.", "Payment is handled by Flutterwave."]
              ).map((t) => <li key={t}>{t}</li>)}
            </ul>
          </div>
        </aside>
      </section>

      <div className={cn("py-14 sm:py-20", gutter)}>
        <ProductReviews productId={product.slug || product.id} />
      </div>

      {/* On phones the buy button stays in reach once the top of the page has gone. */}
      {showBar && !blocked && !(hasTiers && !pastTickets) && (
        <div className="fixed inset-x-0 bottom-0 z-[899] flex items-center justify-between gap-3 bg-surface py-3 pl-5 pr-24 shadow-[0_-10px_30px_rgb(6_14_83/0.16)] lg:hidden" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
          <p className="min-w-0 truncate text-xl font-extrabold tracking-tight tabular-nums text-ink">{price}</p>
          <button type="button" onClick={buy} className={btn({ size: "md" })}>{buyLabel}</button>
        </div>
      )}
    </div>
  );
}
