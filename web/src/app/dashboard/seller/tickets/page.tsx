"use client";
import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { DashboardPage, Figure, Filters, Loading, Rows, Status } from "@/components/dashboard/dashboard-layout";
import { Empty, btn } from "@/components/kit";
import { useAuth } from "@/lib/auth/auth-context";
import { moment, naira } from "@/lib/product";
import { cn } from "@/lib/utils";

interface EventTicket {
  ticket_id: string;
  buyer: { full_name: string; email: string };
  event: { title: string; event_date: string };
  quantity: number;
  is_used: boolean;
  used_at: string | null;
  verified_by: { full_name: string } | null;
  verified_at: string | null;
  created_at: string;
  purchase_reference: string;
  payment_amount: string;
  ticket_tier?: { name: string; display_name?: string; color?: string; price: string; category?: { name: string; color: string } };
}

interface Stats { total: number; valid: number; used: number }

type Filter = "all" | "valid" | "used";

export default function SellerBuyersPage() {
  const { isAuthenticated } = useAuth();
  const [tickets, setTickets] = useState<EventTicket[]>([]);
  const [stats, setStats] = useState<Stats>({ total: 0, valid: 0, used: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");

  const load = useCallback(async () => {
    setRefreshing(true);
    const [t, s] = await Promise.allSettled([fetch("/api/seller/tickets"), fetch("/api/seller/tickets/stats")]);
    try {
      if (t.status !== "fulfilled" || !t.value.ok) throw new Error();
      const list = await t.value.json();
      setTickets(Array.isArray(list) ? list : []);
      if (s.status === "fulfilled" && s.value.ok) {
        const d = await s.value.json();
        setStats({ total: d.total_tickets || 0, valid: d.valid_tickets || 0, used: d.used_tickets || 0 });
      }
    } catch {
      toast.error("Couldn't load your buyers");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { if (isAuthenticated) load(); }, [isAuthenticated, load]);

  const shown = tickets.filter((t) => filter === "all" || t.is_used === (filter === "used"));

  return (
    <DashboardPage
      role="seller" title="Buyers" lead="Everyone holding a ticket or access code from you."
      actions={<button type="button" onClick={load} disabled={refreshing} className={btn({ tone: "soft" })}><RefreshCw className={cn(refreshing && "animate-spin")} /> Refresh</button>}
    >
      {loading ? <Loading rows={5} /> : tickets.length === 0 ? (
        <Empty title="No buyers yet.">When someone buys a ticket, their name and ticket show up here.</Empty>
      ) : (
        <>
          <div className="mb-10 grid grid-cols-3 gap-x-6">
            <Figure label="Tickets" value={stats.total} />
            <Figure label="Not used" value={stats.valid} />
            <Figure label="Used" value={stats.used} />
          </div>
          <div className="mb-6">
            <Filters label="Show" value={filter} onChange={setFilter} options={[{ id: "all", label: "Everyone" }, { id: "valid", label: "Not used" }, { id: "used", label: "Used" }]} />
          </div>
          {shown.length === 0 ? <p className="py-6 text-lg text-body">{filter === "used" ? "Nobody has been scanned in yet." : "Every ticket has been used."}</p> : (
            <Rows>
              {shown.map((t) => (
                <li key={t.ticket_id} className="flex items-start justify-between gap-5 py-5">
                  <div className="min-w-0">
                    <p className="text-xl font-bold leading-tight tracking-tight text-ink [overflow-wrap:anywhere]">{t.buyer.full_name || t.buyer.email}</p>
                    <p className="mt-1 text-lg text-body">
                      {t.event.title}{t.ticket_tier && `, ${t.ticket_tier.display_name || t.ticket_tier.name}`}{t.quantity > 1 && ` × ${t.quantity}`}
                    </p>
                    <p className="mt-1 text-body">
                      {t.is_used && t.verified_at
                        ? `Scanned ${moment(t.verified_at)}${t.verified_by ? ` by ${t.verified_by.full_name}` : ""}`
                        : `Bought ${moment(t.created_at)}`}
                    </p>
                    <p className="mt-1 font-mono text-sm text-body [overflow-wrap:anywhere]">{t.purchase_reference}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="mb-1.5 text-xl font-extrabold tabular-nums text-ink">{naira(t.payment_amount)}</p>
                    <Status tone={t.is_used ? "plain" : "good"}>{t.is_used ? "Used" : "Not used"}</Status>
                  </div>
                </li>
              ))}
            </Rows>
          )}
        </>
      )}
    </DashboardPage>
  );
}
