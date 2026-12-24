"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Minus, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Band, Busy, Title, btn, gutter } from "@/components/kit";
import { Flat } from "@/components/objects/flat";
import o from "@/components/objects/objects.module.css";
import { useCart } from "@/lib/cart/cart-context";
import { useAuth } from "@/lib/auth/auth-context";
import { errorMessage } from "@/lib/api/errors";
import { naira, shapeOf } from "@/lib/product";
import { cn, getImageUrl } from "@/lib/utils";

interface AppliedCoupon {
  code: string;
  seller_name: string;
  discount_total: string;
}

export default function CartPage() {
  const { items, removeItem, updateQuantity, getTotal, clearCart } = useCart();
  const { user, isAuthenticated, initialized } = useAuth();
  const router = useRouter();
  const [processing, setProcessing] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);

  useEffect(() => {
    // Wait until we know: on a refresh everyone looks signed out for a moment.
    if (initialized && !isAuthenticated) router.push("/login");
  }, [initialized, isAuthenticated, router]);

  const cartItemsPayload = () =>
    items.map((item) => ({
      product_id: item.productId,
      quantity: item.quantity,
      ...(item.tierId && { ticket_tier_id: item.tierId }),
    }));

  // Re-check the applied code whenever the cart itself changes — removing the
  // item it discounted, or dropping the quantity, can make it stop applying.
  // Silent: this isn't the buyer's action, so it only speaks up if the code
  // no longer works.
  useEffect(() => {
    if (!appliedCoupon || items.length === 0) return;
    (async () => {
      try {
        const res = await fetch("/api/payments/coupons/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: appliedCoupon.code, items: cartItemsPayload() }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message);
        setAppliedCoupon({ code: data.code, seller_name: data.seller_name, discount_total: data.discount_total });
      } catch (err) {
        setAppliedCoupon(null);
        toast.error(errorMessage(err, "Your discount code no longer applies"));
      }
    })();
    // Only the cart contents should re-trigger this, not the coupon we just set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  const applyCoupon = async () => {
    if (!couponInput.trim()) return;
    try {
      setApplyingCoupon(true);
      const res = await fetch("/api/payments/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: couponInput.trim(), items: cartItemsPayload() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not apply that code");
      setAppliedCoupon({ code: data.code, seller_name: data.seller_name, discount_total: data.discount_total });
      setCouponInput("");
      toast.success(`${data.code} applied`);
    } catch (err) {
      toast.error(errorMessage(err, "Could not apply that code"));
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleCheckout = async () => {
    if (!user?.email) { toast.error("Please log in to checkout"); return; }
    if (items.length === 0) { toast.error("Your cart is empty"); return; }

    try {
      setProcessing(true);
      const response = await fetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cartItemsPayload(),
          email: user.email,
          payment_provider: "flutterwave",
          ...(appliedCoupon && { coupon_code: appliedCoupon.code }),
        }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Checkout failed");
      if (data.authorization_url) {
        window.location.href = data.authorization_url;
      } else {
        throw new Error("No payment URL received");
      }
    } catch (error: any) {
      toast.error(error.message || "Checkout failed. Please try again.");
      setProcessing(false);
    }
  };

  if (!isAuthenticated) return <div className="min-h-svh" />;

  const total = getTotal();
  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
  const discount = appliedCoupon ? Number(appliedCoupon.discount_total) : 0;
  const finalTotal = Math.max(0, total - discount);

  if (items.length === 0) {
    return (
      <Band className="flex min-h-[80svh] flex-col justify-center pb-20">
        <Title>Nothing in your cart.</Title>
        <div className="mt-8"><Link href="/products" className={btn({ tone: "white", size: "lg" })}>Browse products</Link></div>
      </Band>
    );
  }

  return (
    <div className={cn("grid grid-cols-1 items-start gap-x-[5vw] gap-y-10 pb-20 pt-8 sm:pt-14 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]", gutter)}>
      <div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Title className="text-ink">Your cart</Title>
          <button type="button" onClick={clearCart} className={btn({ tone: "quiet", size: "sm" })}>Empty it</button>
        </div>

        <ul className="mt-8 border-t-2 border-line-strong">
          {items.map((item) => {
            const price = Number(item.tier?.price || item.product?.price || 0);
            const title = item.product?.title || "Product";
            const shape = shapeOf(item.product?.product_type);
            return (
              <li key={`${item.productId}-${item.tierId || "none"}`} className="flex gap-4 border-b-2 border-line-strong py-6 sm:gap-7">
                <div className={cn(o.slot, "h-28 w-24 shrink-0 sm:h-36 sm:w-32")} aria-hidden="true">
                  <Flat art={{ title, cover: getImageUrl(item.product?.cover_image) || null }} shape={shape} />
                </div>
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="line-clamp-2 text-xl font-bold leading-tight tracking-tight text-ink sm:text-2xl">{title}</p>
                  <p className="mt-1 text-body">{item.tier ? `${item.tier.name}, ` : ""}{naira(price)} each</p>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-4">
                    <div className="flex items-center gap-1">
                      <button type="button" aria-label={`One fewer of ${title}`} onClick={() => updateQuantity(item.productId, item.tierId, item.quantity - 1)} className={btn({ tone: "soft", size: "icon" })}>
                        {item.quantity === 1 ? <Trash2 /> : <Minus />}
                      </button>
                      <span className="w-10 text-center text-xl font-extrabold tabular-nums text-ink">{item.quantity}</span>
                      <button type="button" aria-label={`One more of ${title}`} onClick={() => updateQuantity(item.productId, item.tierId, item.quantity + 1)} className={btn({ tone: "soft", size: "icon" })}><Plus /></button>
                    </div>
                    <p className="text-2xl font-extrabold tracking-tight tabular-nums text-ink">{naira(price * item.quantity)}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <Link href="/products" className={cn(btn({ tone: "quiet" }), "-ml-6 mt-5")}>Keep shopping</Link>
      </div>

      <aside className="rounded-[28px] bg-brand-950 p-6 text-white sm:p-9 lg:sticky lg:top-28">
        <p className="text-lg text-brand-200">Total</p>
        <p className="mt-1 text-[clamp(3rem,5.2vw,5rem)] font-extrabold leading-[0.95] tracking-[-0.05em] tabular-nums">{naira(finalTotal)}</p>

        <dl className="mt-7 space-y-3 text-lg">
          <div className="flex justify-between gap-4"><dt className="text-brand-200">{totalItems} {totalItems === 1 ? "item" : "items"}</dt><dd className="font-bold tabular-nums">{naira(total)}</dd></div>
          {appliedCoupon && (
            <div className="flex justify-between gap-4">
              <dt className="text-brand-200">
                {appliedCoupon.code}, from {appliedCoupon.seller_name}
                <button type="button" onClick={() => setAppliedCoupon(null)} aria-label={`Remove ${appliedCoupon.code}`} className="-my-2 ml-1 inline-grid size-9 place-items-center rounded-full align-middle hover:bg-white/15"><X className="size-4" /></button>
              </dt>
              <dd className="shrink-0 font-bold tabular-nums">−{naira(discount)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-4"><dt className="text-brand-200">Processing fee</dt><dd className="text-right">Shown at payment</dd></div>
        </dl>

        {!appliedCoupon && (
          <div className="mt-7 flex gap-2">
            <label htmlFor="coupon" className="sr-only">Discount code</label>
            <input
              id="coupon" value={couponInput} onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === "Enter" && applyCoupon()} placeholder="Discount code"
              className="h-13 min-w-0 flex-1 rounded-full bg-white/12 px-6 text-base font-bold uppercase text-white outline-none placeholder:font-medium placeholder:normal-case placeholder:text-brand-200 focus-visible:ring-2 focus-visible:ring-white"
            />
            <button type="button" onClick={applyCoupon} disabled={applyingCoupon || !couponInput.trim()} className={btn({ tone: "line" })}>
              <Busy on={applyingCoupon} label="Checking">Apply</Busy>
            </button>
          </div>
        )}

        <button type="button" onClick={handleCheckout} disabled={processing} className={cn(btn({ tone: "white", size: "lg" }), "mt-7 w-full")}>
          <Busy on={processing} label="Opening payment">Pay {naira(finalTotal)}</Busy>
        </button>
        <p className="mt-4 text-brand-200">You pay on Flutterwave&apos;s secure page, then come straight back here.</p>
      </aside>
    </div>
  );
}
