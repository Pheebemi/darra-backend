"use client";
import { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { toast } from "sonner";
import { Busy, btn } from "@/components/kit";
import { AuthShell } from "@/components/site/auth-shell";
import { cn } from "@/lib/utils";

function VerifyOTPInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const email = searchParams.get("email") || "";
  const isLogin = searchParams.get("isLogin") === "true";
  const [digits, setDigits] = useState(["", "", "", "", "", ""]);
  const [isResending, setIsResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const { fetchProfile } = useAuth();
  const [verifying, setVerifying] = useState(false);
  const otp = digits.join("");

  const handleVerify = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (otp.length !== 6) { toast.error("Please enter all 6 digits"); return; }
    if (verifying) return;
    setVerifying(true);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp, isLogin }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Verification failed");
      if (isLogin) {
        await fetchProfile();
        toast.success("Welcome back!");
        router.push("/");
      } else {
        toast.success("Email verified! Please sign in.");
        setTimeout(() => router.push("/login"), 2000);
      }
    } catch (error: any) {
      toast.error(error.message || "Invalid code. Please try again.");
      setDigits(["", "", "", "", "", ""]);
      inputRefs.current[0]?.focus();
    } finally {
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    setIsResending(true);
    try {
      const res = await fetch("/api/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      toast.success("New code sent to your email");
      setCooldown(60);
    } catch (error: any) {
      toast.error(error.message || "Failed to resend code");
    } finally {
      setIsResending(false);
    }
  };

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  useEffect(() => {
    if (otp.length === 6) handleVerify();
    // Only a completed code should trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otp]);

  useEffect(() => {
    if (!email) router.push(isLogin ? "/login" : "/register");
  }, [email, isLogin, router]);

  const handleDigitChange = (i: number, value: string) => {
    const digit = value.replace(/\D/g, "").slice(-1);
    const next = [...digits];
    next[i] = digit;
    setDigits(next);
    if (digit && i < 5) inputRefs.current[i + 1]?.focus();
  };

  const handleKeyDown = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      if (digits[i]) { const n = [...digits]; n[i] = ""; setDigits(n); }
      else if (i > 0) inputRefs.current[i - 1]?.focus();
    } else if (e.key === "ArrowLeft" && i > 0) inputRefs.current[i - 1]?.focus();
    else if (e.key === "ArrowRight" && i < 5) inputRefs.current[i + 1]?.focus();
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    const next = [...digits];
    pasted.split("").forEach((ch, i) => { next[i] = ch; });
    setDigits(next);
    inputRefs.current[Math.min(pasted.length, 5)]?.focus();
  };

  if (!email) return null;

  return (
    <AuthShell title="Check your email." lead={<>We sent a 6-digit code to <strong className="font-bold [overflow-wrap:anywhere]">{email}</strong>.</>}>
      <form onSubmit={handleVerify}>
        <fieldset disabled={verifying}>
          <legend className="mb-3 text-base font-bold">Your code</legend>
          <div className="grid grid-cols-6 gap-2 sm:gap-3" onPaste={handlePaste}>
            {digits.map((digit, i) => (
              <input
                key={i}
                ref={(el) => { inputRefs.current[i] = el; }}
                type="text"
                inputMode="numeric"
                autoComplete={i === 0 ? "one-time-code" : "off"}
                aria-label={`Digit ${i + 1}`}
                maxLength={1}
                value={digit}
                onChange={(e) => handleDigitChange(i, e.target.value)}
                onKeyDown={(e) => handleKeyDown(i, e)}
                autoFocus={i === 0}
                className={cn(
                  "aspect-[4/5] w-full min-w-0 rounded-2xl border-2 text-center text-3xl font-extrabold tabular-nums outline-none focus:border-brand-500 disabled:opacity-50 sm:text-4xl",
                  digit ? "border-brand-500 bg-brand-soft text-accent-link" : "border-line-strong bg-surface text-ink",
                )}
              />
            ))}
          </div>
        </fieldset>
        <p className="mt-3 text-body">It works for 10 minutes. Check spam if it is not there.</p>
        <button type="submit" disabled={verifying || otp.length !== 6} className={cn(btn({ size: "lg" }), "mt-6 w-full")}>
          <Busy on={verifying} label="Checking">Verify</Busy>
        </button>
      </form>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        {cooldown > 0 ? (
          <p className="text-body">You can ask for another code in <span className="font-bold tabular-nums text-ink">{cooldown}s</span>.</p>
        ) : (
          <button type="button" onClick={handleResend} disabled={verifying || isResending} className={btn({ tone: "soft", size: "sm" })}>
            <Busy on={isResending} label="Sending">Send a new code</Busy>
          </button>
        )}
        <Link href={isLogin ? "/login" : "/register"} className="font-bold text-accent-link underline-offset-4 hover:underline">Use another email</Link>
      </div>
    </AuthShell>
  );
}

export default function VerifyOTPPage() {
  return (
    <Suspense fallback={<div className="min-h-svh" />}>
      <VerifyOTPInner />
    </Suspense>
  );
}
