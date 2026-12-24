"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { toast } from "sonner";
import { DashboardPage, Figure, Filters, Loading, Rows, Status } from "@/components/dashboard/dashboard-layout";
import { Empty, H2, btn } from "@/components/kit";
import { StarRating } from "@/components/star-rating";
import { useAuth } from "@/lib/auth/auth-context";
import { moment, naira, paymentState } from "@/lib/product";
import { cn } from "@/lib/utils";

interface AnalyticsData {
  total_revenue: number;
  total_orders: number;
  total_customers: number;
  total_products: number;
  revenue_growth: number;
  orders_growth: number;
  customers_growth: number;
  products_growth: number;
  avg_order_value: number;
  conversion_rate: number;
  avg_rating: number | null;
  review_count: number;
  top_products: Array<{ name: string; sales: number; revenue: number; growth: number }>;
  daily_revenue: Array<{ date: string; revenue: number }>;
}

interface EarningsData {
  total_sales: number;
  total_commission: number;
  total_payouts: number;
  available_balance: number;
}

interface SellerOrder {
  id: number;
  product: { id: number; title: string; price: number; cover_image?: string };
  quantity: number;
  total_price: number;
  status: string;
  created_at: string;
}

interface Product {
  id: number;
  title: string;
  price: number;
  cover_image?: string;
}

const RANGES = [
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
  { id: "1y", label: "1 year" },
] as const;
type Range = (typeof RANGES)[number]["id"];

const whole = (n?: number | null) => (Number(n) || 0).toLocaleString("en-NG");

function Growth({ value }: { value?: number }) {
  if (value === undefined || value === null) return null;
  if (value === 0) return <>Same as before</>;
  return <span className={cn("font-bold", value > 0 ? "text-ok" : "text-err")}>{value > 0 ? "Up" : "Down"} {Math.abs(value)}%</span>;
}

const AllLink = ({ href }: { href: string }) => (
  <Link href={href} className="inline-flex min-h-11 shrink-0 items-center gap-2 font-bold text-accent-link hover:underline">See all <ArrowRight className="size-5" /></Link>
);

export default function SellerDashboard() {
  const { user, isAuthenticated } = useAuth();
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [earnings, setEarnings] = useState<EarningsData | null>(null);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<Range>("7d");

  useEffect(() => {
    if (!isAuthenticated) return;
    let stale = false;
    (async () => {
      const get = async (url: string) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error();
        return res.json();
      };
      const [a, e, o, p] = await Promise.allSettled([
        get(`/api/seller/analytics?timeRange=${range}`),
        get("/api/seller/earnings"),
        get("/api/seller/orders"),
        get("/api/seller/events"),
      ]);
      if (stale) return;
      if (a.status === "fulfilled") setAnalytics(a.value);
      if (e.status === "fulfilled") setEarnings(e.value);
      if (o.status === "fulfilled") setOrders(Array.isArray(o.value) ? o.value.slice(0, 5) : []);
      if (p.status === "fulfilled") setProducts(Array.isArray(p.value) ? p.value : []);
      if ([a, e, o, p].every((r) => r.status === "rejected")) toast.error("Couldn't load your dashboard");
      setLoading(false);
    })();
    return () => { stale = true; };
  }, [isAuthenticated, range]);

  const top = analytics?.top_products ?? [];

  return (
    <DashboardPage
      role="seller" title={user?.brand_name || user?.full_name || "Your store"}
      lead={!!analytics?.review_count && analytics.avg_rating != null && (
        <span className="inline-flex items-center gap-2"><StarRating value={analytics.avg_rating} /> {analytics.avg_rating.toFixed(1)} from {analytics.review_count} {analytics.review_count === 1 ? "review" : "reviews"}</span>
      )}
      actions={<Link href="/dashboard/seller/create-event" className={btn({ size: "lg" })}><Plus /> Add a product</Link>}
    >
      <section className="grid grid-cols-1 items-end gap-x-10 gap-y-8 rounded-[28px] bg-brand-950 p-6 text-white sm:p-10 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div>
          <p className="text-lg text-brand-200">You can withdraw</p>
          <p className="mt-1 text-[clamp(3rem,7.4vw,7rem)] font-extrabold leading-[0.9] tracking-[-0.06em] tabular-nums [overflow-wrap:anywhere]">{loading ? "₦…" : naira(Math.floor(earnings?.available_balance ?? 0))}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/dashboard/seller/earnings/request-payout" className={btn({ tone: "white" })}>Withdraw</Link>
            <Link href="/dashboard/seller/earnings" className={btn({ tone: "line" })}>See earnings</Link>
          </div>
        </div>
        <dl className="space-y-3 text-lg">
          {[
            ["Sold in total", earnings?.total_sales],
            ["Darra's 4% fee", earnings?.total_commission],
            ["Already withdrawn", earnings?.total_payouts],
          ].map(([label, value]) => (
            <div key={label as string} className="flex justify-between gap-4 border-t-2 border-white/20 pt-3">
              <dt className="text-brand-200">{label}</dt><dd className="font-bold tabular-nums">{naira(Math.floor(Number(value) || 0))}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-14">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-5">
          <H2>How it&apos;s going</H2>
          <Filters label="Period" value={range} onChange={setRange} options={RANGES} />
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-9 lg:grid-cols-4">
          <Figure loading={loading} label="Sales" value={naira(Math.floor(analytics?.total_revenue ?? 0))} note={<Growth value={analytics?.revenue_growth} />} />
          <Figure loading={loading} label="Orders" value={whole(analytics?.total_orders)} note={<Growth value={analytics?.orders_growth} />} />
          <Figure loading={loading} label="Customers" value={whole(analytics?.total_customers)} note={<Growth value={analytics?.customers_growth} />} />
          <Figure loading={loading} label="Products" value={whole(analytics?.total_products)} note={<Growth value={analytics?.products_growth} />} />
        </div>
      </section>

      <div className="mt-16 grid grid-cols-1 gap-x-12 gap-y-14 xl:grid-cols-2">
        <section>
          <div className="mb-5 flex items-end justify-between gap-4"><H2>Latest orders</H2>{orders.length > 0 && <AllLink href="/dashboard/seller/orders" />}</div>
          {loading ? <Loading rows={3} /> : orders.length === 0 ? (
            <Empty title="No orders yet." className="!py-10 sm:!px-8">Share your store link. New orders show up here.</Empty>
          ) : (
            <Rows>
              {orders.map((order) => {
                const state = paymentState(order.status);
                return (
                  <li key={order.id} className="flex items-center justify-between gap-5 py-4">
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-lg font-bold leading-tight text-ink">{order.product.title}</p>
                      <p className="mt-1 text-body">{moment(order.created_at)}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="mb-1 text-xl font-extrabold tabular-nums text-ink">{naira(order.total_price)}</p>
                      <Status tone={state.tone}>{state.label}</Status>
                    </div>
                  </li>
                );
              })}
            </Rows>
          )}
        </section>

        <section>
          <div className="mb-5 flex items-end justify-between gap-4"><H2>{top.length ? "Best sellers" : "Your products"}</H2>{(top.length > 0 || products.length > 0) && <AllLink href="/dashboard/seller/inventory" />}</div>
          {loading ? <Loading rows={3} /> : top.length > 0 ? (
            <Rows>
              {top.map((p, i) => (
                <li key={i} className="flex items-center gap-5 py-4">
                  <span className="w-9 shrink-0 text-4xl font-extrabold tracking-[-0.05em] tabular-nums text-accent-link">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-lg font-bold leading-tight text-ink">{p.name}</p>
                    <p className="mt-1 text-body">{whole(p.sales)} sold</p>
                  </div>
                  <p className="shrink-0 text-xl font-extrabold tabular-nums text-ink">{naira(p.revenue)}</p>
                </li>
              ))}
            </Rows>
          ) : products.length > 0 ? (
            <Rows>
              {products.slice(0, 5).map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-5 py-4">
                  <p className="line-clamp-2 min-w-0 text-lg font-bold leading-tight text-ink">{p.title}</p>
                  <p className="shrink-0 text-xl font-extrabold tabular-nums text-ink">{naira(p.price)}</p>
                </li>
              ))}
            </Rows>
          ) : (
            <Empty title="Nothing on sale." className="!py-10 sm:!px-8" action={<Link href="/dashboard/seller/create-event" className={btn()}><Plus /> Add a product</Link>}>Put up your first file or event.</Empty>
          )}
        </section>
      </div>
    </DashboardPage>
  );
}
