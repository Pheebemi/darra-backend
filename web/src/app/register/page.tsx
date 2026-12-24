"use client";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Busy, btn } from "@/components/kit";
import { AuthShell } from "@/components/site/auth-shell";
import { Checks, PasswordField } from "@/components/site/password-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth/auth-context";
import { cn } from "@/lib/utils";

type UserType = "BUYER" | "SELLER";

// A handful of the most common passwords Django's CommonPasswordValidator
// rejects — a fast client-side fail so users get instant feedback. The
// backend runs the full ~20k list and is the real authority.
const COMMON_PASSWORDS = new Set([
  "password", "password1", "12345678", "123456789", "1234567890",
  "qwerty", "qwertyuiop", "111111", "abc123", "letmein", "iloveyou",
  "admin", "welcome", "monkey", "1q2w3e4r", "1qaz2wsx", "trustno1",
]);

function getPasswordChecks(pw: string, email: string, fullName: string) {
  const lower = pw.toLowerCase();
  const emailLocal = email.split("@")[0]?.toLowerCase() || "";
  const nameParts = fullName.toLowerCase().split(/\s+/).filter((p) => p.length >= 3);
  const similar =
    pw.length > 0 &&
    ((emailLocal.length >= 3 && lower.includes(emailLocal)) ||
      nameParts.some((p) => lower.includes(p)));

  return [
    { label: "At least 8 characters", ok: pw.length >= 8 },
    { label: "Not entirely numbers", ok: pw.length > 0 && !/^\d+$/.test(pw) },
    { label: "Not a common password", ok: pw.length > 0 && !COMMON_PASSWORDS.has(lower) },
    { label: "Doesn't contain your name or email", ok: pw.length > 0 && !similar },
  ];
}

export default function RegisterPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [userType, setUserType] = useState<UserType>("BUYER");
  const [brandName, setBrandName] = useState("");
  const [brandSlug, setBrandSlug] = useState("");
  const [brandAvailable, setBrandAvailable] = useState<boolean | null>(null);
  const [checkingBrand, setCheckingBrand] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { register, isLoading } = useAuth();

  const passwordChecks = getPasswordChecks(password, email, fullName);
  const passwordStrong = passwordChecks.every((c) => c.ok);

  useEffect(() => {
    if (!brandName || brandName.length < 2) { setBrandAvailable(null); return; }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setCheckingBrand(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/auth/check-brand-name?brand_name=${encodeURIComponent(brandName)}`);
        const data = await res.json();
        setBrandAvailable(data.available);
      } catch {
        setBrandAvailable(null);
      } finally {
        setCheckingBrand(false);
      }
    }, 500);
  }, [brandName]);

  const seller = userType === "SELLER";

  return (
    <AuthShell title="Join Darra." lead={seller ? "Sell files and event tickets, and get paid to your Nigerian bank account." : "Buy eBooks, music and tickets, and keep them all in one library."}>
      <div role="radiogroup" aria-label="Account type" className="mb-6 grid grid-cols-2 gap-1 rounded-full bg-brand-softer p-1">
        {(["BUYER", "SELLER"] as UserType[]).map((type) => (
          <button
            key={type} type="button" role="radio" aria-checked={userType === type} onClick={() => setUserType(type)}
            className={cn("min-h-12 rounded-full text-base font-bold transition-colors", userType === type ? "bg-brand-500 text-white" : "text-ink hover:text-accent-link")}
          >
            {type === "BUYER" ? "I want to buy" : "I want to sell"}
          </button>
        ))}
      </div>

      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!email || !password || !confirmPassword || !fullName) {
            toast.error("Please fill in all required fields"); return;
          }
          if (!passwordStrong) {
            toast.error("Please choose a stronger password"); return;
          }
          if (password !== confirmPassword) {
            toast.error("Passwords do not match"); return;
          }
          if (userType === "SELLER" && !brandName) {
            toast.error("Please enter your brand name"); return;
          }
          if (userType === "SELLER" && brandAvailable === false) {
            toast.error("That brand name is already taken"); return;
          }
          if (userType === "SELLER" && checkingBrand) {
            toast.error("Please wait while we check your brand name"); return;
          }
          try {
            await register({
              email, password, full_name: fullName, user_type: userType,
              brand_name: userType === "SELLER" ? brandName : undefined,
              brand_slug: userType === "SELLER" && brandSlug ? brandSlug : undefined,
            });
          } catch (_) {}
        }}
      >
        <div>
          <Label htmlFor="fullName" className="mb-2">Full name</Label>
          <Input id="fullName" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} disabled={isLoading} />
        </div>
        <div>
          <Label htmlFor="email" className="mb-2">Email</Label>
          <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} disabled={isLoading} />
        </div>

        {seller && (
          <>
            <div>
              <Label htmlFor="brandName" className="mb-2">Store name</Label>
              <div className="relative">
                <Input
                  id="brandName" value={brandName} onChange={(e) => setBrandName(e.target.value)} disabled={isLoading} aria-describedby="brand-note"
                  className={cn("pr-12", brandAvailable === false && "border-err focus-visible:border-err", brandAvailable && "border-ok focus-visible:border-ok")}
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 [&_svg]:size-5">
                  {checkingBrand ? <Loader2 className="animate-spin text-body" /> : brandAvailable ? <CheckCircle2 className="text-ok" /> : brandAvailable === false && <XCircle className="text-err" />}
                </span>
              </div>
              <p id="brand-note" aria-live="polite" className={cn("mt-2 text-[0.9375rem]", brandAvailable ? "text-ok" : brandAvailable === false ? "text-err" : "text-body")}>
                {checkingBrand ? "Checking the name…" : brandAvailable ? "That name is free." : brandAvailable === false ? "Someone already has that name." : "What buyers will see on your store."}
              </p>
            </div>
            <div>
              <Label htmlFor="brandSlug" className="mb-2">Store link <span className="font-normal text-body">(optional)</span></Label>
              <div className="flex items-center rounded-2xl border-2 border-line-strong bg-surface focus-within:border-brand-500">
                <span className="shrink-0 pl-4 text-body">darra.com.ng/store/</span>
                <input id="brandSlug" placeholder="your-store" value={brandSlug} onChange={(e) => setBrandSlug(e.target.value)} disabled={isLoading} className="h-12 min-w-0 flex-1 bg-transparent pr-4 text-base outline-none disabled:opacity-50" />
              </div>
            </div>
          </>
        )}

        <div>
          <PasswordField id="password" label="Password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={isLoading} />
          {password.length > 0 && <Checks items={passwordChecks} />}
        </div>
        <PasswordField id="confirm" label="Password again" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} disabled={isLoading} />

        <button type="submit" disabled={isLoading} className={cn(btn({ size: "lg" }), "w-full")}>
          <Busy on={isLoading} label="Creating your account">{seller ? "Open my store" : "Create account"}</Busy>
        </button>
      </form>
      <p className="mt-6 text-body">
        Already have an account? <Link href="/login" className="font-bold text-accent-link underline-offset-4 hover:underline">Sign in</Link>
      </p>
    </AuthShell>
  );
}
