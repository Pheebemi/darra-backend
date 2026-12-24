"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DashboardPage, Loading, Rows, Status } from "@/components/dashboard/dashboard-layout";
import { Busy, Panel, btn } from "@/components/kit";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/lib/api/errors";
import { useAuth } from "@/lib/auth/auth-context";
import { cn } from "@/lib/utils";

interface Bank {
  name: string;
  code: string;
}

interface SavedBankAccount {
  id: string;
  bank_name: string;
  bank_code: string;
  account_number: string;
  account_name: string;
  is_primary?: boolean;
  created_at: string;
}

export default function BankDetailsPage() {
  const { isAuthenticated } = useAuth();
  const [accounts, setAccounts] = useState<SavedBankAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [adding, setAdding] = useState(false);
  const [bank, setBank] = useState<Bank | null>(null);
  const [query, setQuery] = useState("");
  const [number, setNumber] = useState("");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<SavedBankAccount | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadAccounts = useCallback(async () => {
    try {
      const res = await fetch("/api/bank-details");
      if (!res.ok) throw new Error();
      const data = await res.json();
      const list = Array.isArray(data) ? data : [];
      setAccounts(list);
      if (list.length === 0) setAdding(true);
    } catch {
      toast.error("Couldn't load your bank accounts");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    loadAccounts();
    fetch("/api/banks")
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        const list = Array.isArray(data) ? data : data?.data;
        if (!res.ok || !Array.isArray(list)) throw new Error(data?.message || data?.error || "Couldn't load the list of banks");
        setBanks(list);
      })
      .catch((err) => toast.error(errorMessage(err, "Couldn't load the list of banks")));
  }, [isAuthenticated, loadAccounts]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return banks.filter((b) => b.name.toLowerCase().includes(q));
  }, [banks, query]);

  const reset = () => { setBank(null); setQuery(""); setNumber(""); };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bank || number.length !== 10) { toast.error("Pick a bank and type the 10-digit account number"); return; }
    setSaving(true);
    try {
      const res = await fetch("/api/bank-details", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bank_code: bank.code, bank_name: bank.name, account_number: number }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.status) throw new Error(data.message || data.error || "We couldn't confirm that account");
      toast.success(`${data.account_name || "Account"} added`);
      reset();
      setAdding(false);
      await loadAccounts();
    } catch (err) {
      toast.error(errorMessage(err, "Network error. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!removing) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/bank-details/${removing.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      toast.success("Bank account removed");
      setRemoving(null);
      await loadAccounts();
    } catch {
      toast.error("Couldn't remove that account");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <DashboardPage
      role="seller" title="Bank details" lead="Where your withdrawals are paid." narrow
      back={{ href: "/dashboard/seller/settings", label: "Settings" }}
      actions={!loading && !adding && <button type="button" onClick={() => setAdding(true)} className={btn()}><Plus /> Add an account</button>}
    >
      {loading ? <Loading rows={2} /> : (
        <>
          {accounts.length > 0 && (
            <Rows className="mb-10">
              {accounts.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-5 py-6">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-3 text-2xl font-extrabold leading-tight tracking-[-0.03em] text-ink [overflow-wrap:anywhere]">{a.account_name} {a.is_primary && <Status tone="plain">Main account</Status>}</p>
                    <p className="mt-1 text-lg text-body">{a.bank_name}, <span className="tabular-nums">{a.account_number}</span></p>
                  </div>
                  <button type="button" onClick={() => setRemoving(a)} aria-label={`Remove ${a.bank_name} ${a.account_number}`} className={btn({ tone: "danger", size: "icon" })}><Trash2 /></button>
                </li>
              ))}
            </Rows>
          )}

          {adding && (
            <Panel>
              <form onSubmit={save} className="space-y-6">
                <h2 className="text-2xl font-extrabold tracking-[-0.03em] text-ink">Add an account</h2>
                <div>
                  <Label htmlFor="bank" className="mb-2">Bank</Label>
                  {bank ? (
                    <div className="flex items-center justify-between gap-4 rounded-2xl border-2 border-brand-500 bg-brand-soft py-2 pl-4 pr-2">
                      <span className="flex min-w-0 items-center gap-3 font-bold text-ink"><Check className="size-5 shrink-0 text-accent-link" /> {bank.name}</span>
                      <button type="button" onClick={() => setBank(null)} className={btn({ tone: "quiet", size: "sm" })}>Change</button>
                    </div>
                  ) : (
                    <>
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-body" />
                        <Input id="bank" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={banks.length ? "Type your bank's name" : "Loading banks…"} autoComplete="off" className="pl-12" />
                      </div>
                      <ul className="mt-2 max-h-64 overflow-y-auto rounded-2xl bg-brand-soft p-1.5">
                        {matches.map((b, i) => (
                          <li key={`${b.code}-${i}`}>
                            <button type="button" onClick={() => { setBank(b); setQuery(""); }} className="flex min-h-11 w-full items-center rounded-xl px-3.5 text-left font-bold text-ink hover:bg-brand-500 hover:text-white">{b.name}</button>
                          </li>
                        ))}
                        {banks.length > 0 && matches.length === 0 && <li className="p-3.5 text-body">No bank by that name.</li>}
                      </ul>
                    </>
                  )}
                </div>
                <div>
                  <Label htmlFor="accountNumber" className="mb-2">Account number</Label>
                  <Input id="accountNumber" inputMode="numeric" autoComplete="off" maxLength={10} placeholder="10 digits" value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, ""))} className="text-xl font-bold tabular-nums tracking-wider" aria-describedby="number-note" />
                  <p id="number-note" className="mt-2 text-body">{number && number.length < 10 ? `${10 - number.length} more to go.` : "We check the name on the account before saving it."}</p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <button type="submit" disabled={saving || !bank || number.length !== 10} className={btn()}><Busy on={saving} label="Checking the account">Save account</Busy></button>
                  {accounts.length > 0 && <button type="button" onClick={() => { reset(); setAdding(false); }} className={btn({ tone: "quiet" })}>Cancel</button>}
                </div>
              </form>
            </Panel>
          )}
        </>
      )}

      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove this account?</DialogTitle>
            <DialogDescription>{removing?.account_name}, {removing?.bank_name} {removing?.account_number}. You can add it again later.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={remove} disabled={deleting} className={btn({ tone: "danger" })}><Busy on={deleting} label="Removing">Remove it</Busy></button>
            <button type="button" onClick={() => setRemoving(null)} className={cn(btn({ tone: "quiet" }))}>Keep it</button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardPage>
  );
}
