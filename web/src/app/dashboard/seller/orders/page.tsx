"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { DashboardPage, Figure, Loading, Rows, Status } from "@/components/dashboard/dashboard-layout";
import { Empty, btn } from "@/components/kit";
import { useAuth } from "@/lib/auth/auth-context";
import { moment, naira, paymentState, typeLabel } from "@/lib/product";
import { cn } from "@/lib/utils";

interface SellerOrder {
  id: number;
  product: {
    id: number;
    title: string;
    price: number;
    product_type?: string;
    cover_image?: string;
  };
  quantity: number;
  total_price: number;
  unit_price?: number;
  status: string;
  payment_status?: string;
  payment_reference?: string;
  created_at: string;
  customer?: {
    name: string;
    email: string;
  };
}

export default function OrdersPage() {
  const { isAuthenticated } = useAuth();
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/seller/orders");
      if (!res.ok) throw new Error();
      const data = await res.json();
      setOrders(Array.isArray(data) ? data : []);
    } catch {
      toast.error("Couldn't load your orders");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { if (isAuthenticated) load(); }, [isAuthenticated, load]);

  const paid = orders.filter((o) => paymentState(o.payment_status || o.status).tone === "good");

  return (
    <DashboardPage
      role="seller" title="Orders"
      actions={<button type="button" onClick={load} disabled={refreshing} className={btn({ tone: "soft" })}><RefreshCw className={cn(refreshing && "animate-spin")} /> Refresh</button>}
    >
      {loading ? <Loading rows={5} /> : orders.length === 0 ? (
        <Empty title="No orders yet." action={<Link href="/dashboard/seller/store" className={btn()}>Get your store link</Link>}>
          Every sale shows up here with the buyer&apos;s name and email.
        </Empty>
      ) : (
        <>
          <div className="mb-12 grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-3">
            <Figure label="Orders" value={orders.length} />
            <Figure label="Paid" value={paid.length} />
            <Figure label="Money in" value={naira(paid.reduce((sum, o) => sum + (Number(o.total_price) || 0), 0))} />
          </div>
          <Rows>
            {orders.map((order) => {
              const open = expanded === order.id;
              const state = paymentState(order.payment_status || order.status);
              const details: [string, React.ReactNode][] = [
                ["Email", order.customer?.email && <a href={`mailto:${order.customer.email}`} className="font-bold text-accent-link hover:underline">{order.customer.email}</a>],
                ["Quantity", order.quantity],
                ["Price each", order.unit_price != null && naira(order.unit_price)],
                ["Kind", typeLabel(order.product.product_type)],
                ["Payment reference", order.payment_reference && <span className="font-mono text-[0.9375rem]">{order.payment_reference}</span>],
              ];
              return (
                <li key={order.id}>
                  <button type="button" aria-expanded={open} onClick={() => setExpanded(open ? null : order.id)} className="flex w-full items-center gap-4 py-5 text-left sm:gap-6">
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-xl font-bold leading-tight tracking-tight text-ink">{order.product.title}</span>
                      <span className="mt-1 block text-body">{order.customer?.name || "A buyer"}, {moment(order.created_at)}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row-reverse sm:items-center sm:gap-5">
                      <span className="text-xl font-extrabold tabular-nums text-ink sm:text-2xl">{naira(order.total_price)}</span>
                      <Status tone={state.tone}>{state.label}</Status>
                    </span>
                    <ChevronDown className={cn("size-6 shrink-0 text-accent-link transition-transform", open && "rotate-180")} />
                  </button>
                  {open && (
                    <dl className="grid grid-cols-1 gap-x-8 gap-y-4 pb-7 sm:grid-cols-2">
                      {details.filter(([, v]) => v).map(([label, value]) => (
                        <div key={label} className="min-w-0"><dt className="text-body">{label}</dt><dd className="text-lg font-bold text-ink [overflow-wrap:anywhere]">{value}</dd></div>
                      ))}
                    </dl>
                  )}
                </li>
              );
            })}
          </Rows>
        </>
      )}
    </DashboardPage>
  );
}
