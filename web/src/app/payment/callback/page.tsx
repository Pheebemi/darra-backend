"use client";
import { useEffect, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Band, Title, btn } from "@/components/kit";
import { useCart } from "@/lib/cart/cart-context";

function CallbackInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { clearCart } = useCart();
  const [status, setStatus] = useState<"loading" | "success" | "failed">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const reference =
      searchParams.get("reference") ||
      searchParams.get("trxref") ||
      searchParams.get("tx_ref");
    const fwStatus = searchParams.get("status");

    // If provider sends an explicit failure, stop early.
    if (
      fwStatus &&
      ["failed", "cancelled", "error"].includes(fwStatus.toLowerCase())
    ) {
      setStatus("failed");
      setMessage("Payment reported as failed by provider.");
      return;
    }

    // Proceed to verify when we have a reference; if missing, try tx_ref and still attempt verify.
    if (!reference) {
      setStatus("failed");
      setMessage("No payment reference found in callback.");
      return;
    }

    verifyPayment(reference);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const verifyPayment = async (reference: string) => {
    try {
      const response = await fetch(`/api/payments/verify/${reference}`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Payment verification failed");
      }

      const payment = data.payment || data;
      if (
        payment?.status === "success" ||
        payment?.status === "successful" ||
        payment?.status === "completed"
      ) {
        setStatus("success");
        setMessage("Your order is confirmed and ready in your library.");
        clearCart();
        setTimeout(() => {
          router.push("/dashboard/buyer/library");
        }, 2500);
      } else {
        setStatus("failed");
        setMessage("Payment verification did not return success.");
      }
    } catch (error: any) {
      setStatus("failed");
      setMessage(error.message || "Failed to verify payment");
    }
  };

  if (status === "loading") return <Checking />;

  if (status === "failed") {
    return (
      <Band tone="navy" className="flex min-h-svh flex-col justify-center pb-20">
        <Title>{"Payment didn't go through."}</Title>
        <p className="mt-6 max-w-xl text-xl text-brand-200">{message}</p>
        <p className="mt-3 max-w-xl text-lg text-brand-200">
          If money left your account, don&apos;t pay again. Email <a href="mailto:support@darra.com.ng" className="font-bold text-white underline underline-offset-4">support@darra.com.ng</a> and we&apos;ll check.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/cart" className={btn({ tone: "white", size: "lg" })}>Back to my cart</Link>
          <Link href="/products" className={btn({ tone: "line", size: "lg" })}>Browse products</Link>
        </div>
      </Band>
    );
  }

  return (
    <Band className="flex min-h-svh flex-col justify-center pb-20">
      <Title>{"It's yours."}</Title>
      <p className="mt-6 max-w-xl text-xl font-medium">{message}</p>
      <p className="mt-2 text-lg">Taking you there now.</p>
      <div className="mt-8"><Link href="/dashboard/buyer/library" className={btn({ tone: "white", size: "lg" })}>Open my library</Link></div>
    </Band>
  );
}

function Checking() {
  return (
    <Band className="flex min-h-svh flex-col justify-center pb-20">
      <Loader2 className="mb-6 size-14 animate-spin" />
      <Title>Checking your payment.</Title>
      <p className="mt-6 text-xl font-medium">This takes a few seconds. Keep this page open.</p>
    </Band>
  );
}

export default function PaymentCallbackPage() {
  return (
    <Suspense fallback={<Checking />}>
      <CallbackInner />
    </Suspense>
  );
}
