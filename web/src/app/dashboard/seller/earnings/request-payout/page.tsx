"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { DashboardPage, Loading } from "@/components/dashboard/dashboard-layout";
import { Busy, Panel, btn } from "@/components/kit";
import { errorMessage } from "@/lib/api/errors";
import { useAuth } from "@/lib/auth/auth-context";
import { readEarnings } from "@/lib/earnings";
import { naira } from "@/lib/product";
import { cn } from "@/lib/utils";

interface BankAccount {
  id: string;
  bank_code: string;
  bank_name: string;
  account_number: string;
  account_name: string;
}

const MINIMUM = 1000;

export default function RequestPayoutPage() {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [banks, setBanks] = useState<BankAccount[]>([]);
  const [bankId, setBankId] = useState<string | null>(null);
  const [balance, setBalance] = useState(0);
  const [ready, setReady] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    (async () => {
      const [earnings, accounts] = await Promise.allSettled([
        readEarnings(),
        fetch("/api/seller/bank-accounts").then((res) => { if (!res.ok) throw new Error(); return res.json(); }),
      ]);
      // Whole naira only, rounded down so nobody is offered more than they have.
      if (earnings.status === "fulfilled") setBalance(Math.floor(earnings.value.available_balance));
      else toast.error("Couldn't load your balance");
      if (accounts.status === "fulfilled" && Array.isArray(accounts.value)) {
        setBanks(accounts.value);
        setBankId(accounts.value[0]?.id ?? null);
      } else toast.error("Couldn't load your bank accounts");
      setReady(true);
    })();
  }, [isAuthenticated]);

  const value = Number(amount) || 0;
  const bank = banks.find((b) => b.id === bankId);
  const problem = !value ? null
    : value < MINIMUM ? `The least you can withdraw is ${naira(MINIMUM)}.`
    : value > balance ? `You have ${naira(balance)} to withdraw.`
    : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value || problem) { toast.error(problem || "Type how much you want"); return; }
    if (!bank) { toast.error("Pick a bank account"); return; }
    setSending(true);
    try {
      const res = await fetch("/api/seller/request-payout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: value, bank_details: bank.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || data.error || "Couldn't send your request");
      toast.success(data.message || `Request for ${naira(value)} sent. You will be paid within 12-14 hours.`);
      router.push("/dashboard/seller/earnings/payout-history");
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't send your request"));
      setSending(false);
    }
  };

  return (
    <DashboardPage role="seller" title="Withdraw" back={{ href: "/dashboard/seller/earnings", label: "Earnings" }} narrow>
      {!ready ? <Loading rows={3} /> : (
        <form onSubmit={submit} className="space-y-5">
          <Panel>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label htmlFor="amount" className="text-xl font-extrabold tracking-tight text-ink">How much?</label>
              <button type="button" onClick={() => setAmount(String(balance))} disabled={balance < MINIMUM} className={btn({ tone: "soft", size: "sm" })}>All {naira(balance)}</button>
            </div>
            <div className="mt-3 flex items-baseline border-b-4 border-line-strong text-[clamp(3rem,9vw,6rem)] font-extrabold leading-none tracking-[-0.05em] text-ink focus-within:border-brand-500">
              <span aria-hidden="true">₦</span>
              <input
                id="amount" inputMode="numeric" autoComplete="off" placeholder="0" maxLength={13} aria-describedby="amount-note"
                value={value ? value.toLocaleString("en-NG") : ""} onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 10))}
                className="min-w-0 flex-1 bg-transparent py-2 tabular-nums outline-none placeholder:text-line-strong"
              />
            </div>
            <p id="amount-note" aria-live="polite" className={cn("mt-3 text-lg", problem ? "font-bold text-err" : "text-body")}>{problem ?? `From ${naira(MINIMUM)}. Darra's 4% has already come off.`}</p>
          </Panel>

          <Panel>
            <p id="bank-label" className="text-xl font-extrabold tracking-tight text-ink">Which account?</p>
            {banks.length === 0 ? (
              <>
                <p className="mt-2 text-lg text-body">You have not added a bank account yet.</p>
                <Link href="/dashboard/seller/settings/bank-details" className={cn(btn(), "mt-5")}>Add a bank account</Link>
              </>
            ) : (
              <div role="radiogroup" aria-labelledby="bank-label" className="mt-4 space-y-2.5">
                {banks.map((b) => {
                  const on = b.id === bankId;
                  return (
                    <button key={b.id} type="button" role="radio" aria-checked={on} onClick={() => setBankId(b.id)}
                      className={cn("flex w-full items-center gap-4 rounded-2xl border-2 p-4 text-left transition-colors sm:p-5", on ? "border-brand-500 bg-brand-soft" : "border-line-strong hover:border-brand-300")}>
                      <span aria-hidden="true" className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2", on ? "border-brand-500" : "border-line-strong")}>{on && <span className="size-3 rounded-full bg-brand-500" />}</span>
                      <span className="min-w-0">
                        <span className="block text-lg font-bold text-ink [overflow-wrap:anywhere]">{b.account_name}</span>
                        <span className="block text-body">{b.bank_name}, {b.account_number}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </Panel>

          <button type="submit" disabled={!value || !!problem || !bank || sending} className={cn(btn({ size: "lg" }), "w-full")}>
            <Busy on={sending} label="Sending">{value && !problem ? `Withdraw ${naira(value)}` : "Withdraw"}</Busy>
          </button>
          <p className="text-lg text-body">Money arrives within 12 to 14 hours, and we email you when it is sent.</p>
        </form>
      )}
    </DashboardPage>
  );
}
