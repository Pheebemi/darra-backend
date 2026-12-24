"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { DashboardPage, Figure, Loading, Rows, Status } from "@/components/dashboard/dashboard-layout";
import { Empty, btn } from "@/components/kit";
import { useAuth } from "@/lib/auth/auth-context";
import { moment, naira } from "@/lib/product";
import { cn } from "@/lib/utils";

interface PayoutTransaction {
  id: string;
  amount: number | string;
  bank_name: string;
  account_number: string;
  account_name: string;
  status: "pending" | "processing" | "completed" | "failed";
  transfer_reference: string;
  created_at: string;
  processed_at?: string;
}

const STATE = {
  completed: { label: "Paid", tone: "good" },
  processing: { label: "On its way", tone: "wait" },
  pending: { label: "Waiting for approval", tone: "wait" },
  failed: { label: "Failed", tone: "bad" },
} as const;

export default function PayoutHistoryPage() {
  const { isAuthenticated } = useAuth();
  const [payouts, setPayouts] = useState<PayoutTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/seller/payouts");
      if (!res.ok) throw new Error();
      const data = await res.json();
      setPayouts(Array.isArray(data) ? data : []);
    } catch {
      toast.error("Couldn't load your withdrawals");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { if (isAuthenticated) load(); }, [isAuthenticated, load]);

  const paid = payouts.filter((p) => p.status === "completed");

  return (
    <DashboardPage
      role="seller" title="Withdrawals" back={{ href: "/dashboard/seller/earnings", label: "Earnings" }}
      actions={<button type="button" onClick={load} disabled={refreshing} className={btn({ tone: "soft" })}><RefreshCw className={cn(refreshing && "animate-spin")} /> Refresh</button>}
    >
      {loading ? <Loading rows={4} /> : payouts.length === 0 ? (
        <Empty title="You haven't withdrawn yet." action={<Link href="/dashboard/seller/earnings/request-payout" className={btn()}>Withdraw</Link>}>Each withdrawal shows up here with where it has got to.</Empty>
      ) : (
        <>
          <div className="mb-12 grid grid-cols-2 gap-x-6 gap-y-8">
            <Figure label="Paid to you" value={naira(paid.reduce((sum, p) => sum + (Number(p.amount) || 0), 0))} />
            <Figure label="Withdrawals" value={payouts.length} note={`${paid.length} paid`} />
          </div>
          <Rows>
            {payouts.map((p) => {
              const state = STATE[p.status] ?? { label: p.status, tone: "plain" as const };
              return (
                <li key={p.id} className="py-6">
                  <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                    <p className="text-3xl font-extrabold tracking-[-0.04em] tabular-nums text-ink sm:text-4xl">{naira(p.amount)}</p>
                    <Status tone={state.tone}>{state.label}</Status>
                  </div>
                  <p className="mt-2 text-lg text-body [overflow-wrap:anywhere]">To {p.account_name}, {p.bank_name} {p.account_number}</p>
                  <p className="mt-1 text-body">Asked {moment(p.created_at)}{p.processed_at && `, processed ${moment(p.processed_at)}`}</p>
                  <p className="mt-1 font-mono text-sm text-body [overflow-wrap:anywhere]">{p.transfer_reference}</p>
                </li>
              );
            })}
          </Rows>
        </>
      )}
    </DashboardPage>
  );
}
