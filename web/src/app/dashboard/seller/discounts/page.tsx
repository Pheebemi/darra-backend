"use client";
import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DashboardPage, Loading, Rows, Status } from "@/components/dashboard/dashboard-layout";
import { Busy, Empty, btn } from "@/components/kit";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/lib/api/errors";
import { useAuth } from "@/lib/auth/auth-context";
import { day, naira } from "@/lib/product";
import { cn } from "@/lib/utils";

interface ProductLite {
  id: number;
  title: string;
}

interface Coupon {
  id: number;
  code: string;
  discount_type: "percent" | "fixed";
  value: string;
  product_details: ProductLite[];
  max_redemptions: number | null;
  max_redemptions_per_buyer: number;
  expires_at: string | null;
  is_active: boolean;
  redemptions: number;
  revenue: string;
  created_at: string;
}

const discountLabel = (c: Coupon) => (c.discount_type === "percent" ? `${Number(c.value)}% off` : `${naira(c.value)} off`);
const isExpired = (c: Coupon) => !!c.expires_at && new Date(c.expires_at).getTime() < Date.now();

/** Two options side by side, for choices too small for a menu. */
function Choice<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { id: T; label: string }[] }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-1 rounded-full bg-brand-softer p-1">
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}
          className={cn("min-h-11 rounded-full px-3 font-bold transition-colors", value === o.id ? "bg-brand-500 text-white" : "text-ink hover:text-accent-link")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function SellerDiscountsPage() {
  const { isAuthenticated } = useAuth();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<ProductLite[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [removing, setRemoving] = useState<Coupon | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [code, setCode] = useState("");
  const [discountType, setDiscountType] = useState<"percent" | "fixed">("percent");
  const [value, setValue] = useState("20");
  const [scope, setScope] = useState<"all" | "specific">("all");
  const [selectedProductIds, setSelectedProductIds] = useState<number[]>([]);
  const [maxRedemptions, setMaxRedemptions] = useState("");
  const [maxPerBuyer, setMaxPerBuyer] = useState("1");
  const [expiresAt, setExpiresAt] = useState("");

  const fetchCoupons = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/seller/coupons");
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to load discount codes");
      setCoupons(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(errorMessage(err, "Failed to load discount codes"));
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchProducts = useCallback(async () => {
    try {
      const res = await fetch("/api/seller/products");
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.results || [];
      setProducts(list.map((p: { id: number; title: string }) => ({ id: p.id, title: p.title })));
    } catch {
      // Non-fatal — the "specific products" scope just won't have anything to pick.
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchCoupons();
    fetchProducts();
  }, [isAuthenticated, fetchCoupons, fetchProducts]);

  const resetForm = () => {
    setCode("");
    setDiscountType("percent");
    setValue("20");
    setScope("all");
    setSelectedProductIds([]);
    setMaxRedemptions("");
    setMaxPerBuyer("1");
    setExpiresAt("");
  };

  const handleCreate = async () => {
    if (!code.trim()) {
      toast.error("Give the code a name buyers will type");
      return;
    }
    const numericValue = Number(value);
    if (!numericValue || numericValue <= 0) {
      toast.error("Enter a discount amount");
      return;
    }
    if (discountType === "percent" && numericValue > 50) {
      toast.error("Percentage discounts are capped at 50%");
      return;
    }
    if (scope === "specific" && selectedProductIds.length === 0) {
      toast.error("Pick at least one product, or switch to all products");
      return;
    }

    try {
      setSaving(true);
      const res = await fetch("/api/seller/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code.trim(),
          discount_type: discountType,
          value: numericValue,
          products: scope === "specific" ? selectedProductIds : [],
          max_redemptions: maxRedemptions ? Number(maxRedemptions) : null,
          max_redemptions_per_buyer: Number(maxPerBuyer) || 1,
          // Through the end of that day in Nigeria, so a code ending today still works today.
          expires_at: expiresAt ? new Date(`${expiresAt}T23:59:59+01:00`).toISOString() : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to create discount code");
      toast.success(`${data.code} is live`);
      setDialogOpen(false);
      resetForm();
      fetchCoupons();
    } catch (err) {
      toast.error(errorMessage(err, "Failed to create discount code"));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (coupon: Coupon) => {
    try {
      setTogglingId(coupon.id);
      const res = await fetch(`/api/seller/coupons/${coupon.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !coupon.is_active }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to update discount code");
      setCoupons((prev) =>
        prev.map((c) => (c.id === coupon.id ? { ...c, is_active: data.is_active } : c))
      );
    } catch (err) {
      toast.error(errorMessage(err, "Failed to update discount code"));
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async () => {
    if (!removing) return;
    try {
      setDeleting(true);
      const res = await fetch(`/api/seller/coupons/${removing.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Failed to delete discount code");
      setCoupons((prev) => prev.filter((c) => c.id !== removing.id));
      setRemoving(null);
      toast.success("Discount code deleted");
    } catch (err) {
      toast.error(errorMessage(err, "Failed to delete discount code"));
    } finally {
      setDeleting(false);
    }
  };

  // A representative ₦10,000 sale, so the seller sees what the number they
  // just typed actually does to their payout before they save it. Commission
  // is always 4% of the full price — the coupon never changes what Darra
  // takes, only what's left over for the seller.
  const previewValue = Number(value) || 0;
  const sampleList = 10000;
  const sampleDiscount =
    discountType === "percent"
      ? Math.round(sampleList * (previewValue / 100))
      : Math.min(previewValue, sampleList);
  const samplePaid = sampleList - sampleDiscount;
  const sampleCommission = Math.round(sampleList * 0.04);
  const samplePayout = samplePaid - sampleCommission;

  return (
    <DashboardPage
      role="seller" title="Discounts" lead="Codes buyers type in their cart. They only work on your own products."
      actions={<button type="button" onClick={() => setDialogOpen(true)} className={btn({ size: "lg" })}><Plus /> New code</button>}
    >
      {loading ? <Loading rows={3} /> : coupons.length === 0 ? (
        <Empty title="No codes yet." action={<button type="button" onClick={() => setDialogOpen(true)} className={btn()}><Plus /> Make one</button>}>
          Give your audience a reason to buy this week.
        </Empty>
      ) : (
        <Rows>
          {coupons.map((coupon) => {
            const expired = isExpired(coupon);
            const usedUp = coupon.max_redemptions !== null && coupon.redemptions >= coupon.max_redemptions;
            const state = expired ? { tone: "bad", label: "Expired" } as const
              : usedUp ? { tone: "wait", label: "Used up" } as const
              : coupon.is_active ? { tone: "good", label: "Working" } as const
              : { tone: "plain", label: "Paused" } as const;
            return (
              <li key={coupon.id} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-5 py-7">
                <div className="min-w-0 flex-1 basis-72">
                  <p className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <span className="text-3xl font-extrabold tracking-[-0.03em] text-ink [overflow-wrap:anywhere] sm:text-4xl">{coupon.code}</span>
                    <Status tone={state.tone}>{state.label}</Status>
                  </p>
                  <p className="mt-2 text-lg text-body">
                    <span className="font-bold text-ink">{discountLabel(coupon)}</span> {coupon.product_details.length === 0 ? "everything you sell" : coupon.product_details.map((p) => p.title).join(", ")}
                  </p>
                  <p className="mt-1 text-body">
                    {[
                      `Used ${coupon.redemptions}${coupon.max_redemptions ? ` of ${coupon.max_redemptions}` : ""} ${!coupon.max_redemptions && coupon.redemptions === 1 ? "time" : "times"}`,
                      `${naira(coupon.revenue)} in sales`,
                      coupon.expires_at && `${expired ? "ended" : "ends"} ${day(coupon.expires_at)}`,
                    ].filter(Boolean).join(", ")}
                  </p>
                </div>
                <div className="flex gap-2">
                  {!expired && (
                    <button type="button" disabled={togglingId === coupon.id} onClick={() => toggleActive(coupon)} className={btn({ tone: "soft", size: "sm" })}>
                      <Busy on={togglingId === coupon.id} label="Saving">{coupon.is_active ? "Pause" : "Turn on"}</Busy>
                    </button>
                  )}
                  <button type="button" onClick={() => setRemoving(coupon)} aria-label={`Delete ${coupon.code}`} className={cn(btn({ tone: "danger", size: "icon" }), "size-10")}><Trash2 /></button>
                </div>
              </li>
            );
          })}
        </Rows>
      )}

      <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) resetForm(); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>New discount code</DialogTitle></DialogHeader>
          <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); handleCreate(); }}>
            <div>
              <Label htmlFor="coupon-code" className="mb-2">Code</Label>
              <Input id="coupon-code" placeholder="LAUNCH20" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={32} className="text-xl font-extrabold uppercase" />
            </div>
            <div>
              <Label htmlFor="coupon-value" className="mb-2">How much off</Label>
              <div className="space-y-2.5">
                <Choice label="Kind of discount" value={discountType} onChange={setDiscountType} options={[{ id: "percent", label: "Percent" }, { id: "fixed", label: "Naira" }]} />
                <Input id="coupon-value" type="number" inputMode="numeric" min={1} max={discountType === "percent" ? 50 : undefined} value={value} onChange={(e) => setValue(e.target.value)} />
              </div>
              {discountType === "percent" && <p className="mt-2 text-body">Up to 50%.</p>}
            </div>

            {/* What the number does to a payout, before it is saved. */}
            <div className="rounded-2xl bg-brand-soft p-5 text-lg text-body">
              On a {naira(sampleList)} sale the buyer pays <strong className="text-ink">{naira(samplePaid)}</strong> and you get <strong className="text-ink">{naira(samplePayout)}</strong>, after Darra&apos;s {naira(sampleCommission)}.
            </div>

            <div>
              <p className="mb-2 font-bold text-ink">Works on</p>
              <Choice label="Works on" value={scope} onChange={setScope} options={[{ id: "all", label: "Everything" }, { id: "specific", label: "Some products" }]} />
              {scope === "specific" && (
                <div className="mt-2.5 max-h-52 overflow-y-auto rounded-2xl border-2 border-line-strong px-4 py-2">
                  {products.length === 0 ? <p className="py-2 text-body">You have no products yet.</p> : products.map((p) => (
                    <label key={p.id} className="flex min-h-11 cursor-pointer items-center gap-3 text-ink">
                      <Checkbox
                        checked={selectedProductIds.includes(p.id)}
                        onCheckedChange={(checked) => setSelectedProductIds((prev) => (checked ? [...prev, p.id] : prev.filter((id) => id !== p.id)))}
                      />
                      {p.title}
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div><Label htmlFor="max-redemptions" className="mb-2">Uses in total</Label><Input id="max-redemptions" type="number" inputMode="numeric" min={1} placeholder="No limit" value={maxRedemptions} onChange={(e) => setMaxRedemptions(e.target.value)} /></div>
              <div><Label htmlFor="max-per-buyer" className="mb-2">Per buyer</Label><Input id="max-per-buyer" type="number" inputMode="numeric" min={1} value={maxPerBuyer} onChange={(e) => setMaxPerBuyer(e.target.value)} /></div>
            </div>
            <div>
              <Label htmlFor="expires-at" className="mb-2">Last day <span className="font-normal text-body">(optional)</span></Label>
              <Input id="expires-at" type="date" min={new Date().toISOString().split("T")[0]} value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            </div>
            <button type="submit" disabled={saving} className={cn(btn({ size: "lg" }), "w-full")}><Busy on={saving} label="Creating">Create code</Busy></button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {removing?.code}?</DialogTitle>
            <DialogDescription>Buyers won&apos;t be able to use it any more.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={handleDelete} disabled={deleting} className={btn({ tone: "danger" })}><Busy on={deleting} label="Deleting">Delete it</Busy></button>
            <button type="button" onClick={() => setRemoving(null)} className={btn({ tone: "quiet" })}>Keep it</button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardPage>
  );
}
