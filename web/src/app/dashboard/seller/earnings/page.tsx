"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { DashboardPage, Loading } from "@/components/dashboard/dashboard-layout";
import { Empty, H2, btn } from "@/components/kit";
import { errorMessage } from "@/lib/api/errors";
import { useAuth } from "@/lib/auth/auth-context";
import { type Earnings, readEarnings } from "@/lib/earnings";
import { moment, naira } from "@/lib/product";

export default function EarningsPage() {
  const { isAuthenticated } = useAuth();
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setEarnings(await readEarnings());
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't load your earnings"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (isAuthenticated) load(); }, [isAuthenticated, load]);

  return (
    <DashboardPage role="seller" title="Earnings">
      {loading ? <Loading rows={4} /> : !earnings ? (
        <Empty title="We couldn't load your earnings." action={<button type="button" onClick={load} className={btn()}>Try again</button>}>Your money is safe. This is only the page.</Empty>
      ) : (
        <>
          <section className="rounded-[28px] bg-brand-950 p-6 text-white sm:p-10">
            <p className="text-lg text-brand-200">You can withdraw</p>
            <p className="mt-1 text-[clamp(3rem,10vw,9rem)] font-extrabold leading-[0.9] tracking-[-0.06em] tabular-nums [overflow-wrap:anywhere]">{naira(Math.floor(earnings.available_balance))}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/dashboard/seller/earnings/request-payout" className={btn({ tone: "white", size: "lg" })}>Withdraw</Link>
              <Link href="/dashboard/seller/earnings/payout-history" className={btn({ tone: "line", size: "lg" })}>Past withdrawals</Link>
            </div>
          </section>

          <section className="mt-14 grid grid-cols-1 gap-x-12 gap-y-12 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div>
              <H2 className="mb-5">Where it comes from</H2>
              <dl className="border-t-2 border-line-strong text-lg">
                {([
                  ["Everything you sold", earnings.total_sales, ""],
                  ["Darra's 4% fee", earnings.total_commission, "−"],
                  ["Already withdrawn", earnings.total_payouts, "−"],
                ] as const).map(([label, value, sign]) => (
                  <div key={label} className="flex items-baseline justify-between gap-5 border-b-2 border-line-strong py-5">
                    <dt className="text-body">{label}</dt>
                    <dd className="text-2xl font-extrabold tracking-tight tabular-nums text-ink sm:text-3xl">{value > 0 && sign}{naira(value)}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 text-body">Updated {moment(earnings.last_updated)}</p>
            </div>
            <div>
              <h3 className="text-2xl font-extrabold tracking-[-0.03em] text-ink">What Darra takes</h3>
              <p className="mt-3 text-lg leading-relaxed text-body">4% of each sale. You keep the other 96%. If you sell something for ₦1,500, you get <strong className="text-ink">₦1,440</strong>.</p>
            </div>
          </section>
        </>
      )}
    </DashboardPage>
  );
}
