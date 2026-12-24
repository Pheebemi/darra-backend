"use client";
import { useState } from "react";
import Link from "next/link";
import { Busy, btn } from "@/components/kit";
import { AuthShell } from "@/components/site/auth-shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      toast.error("Enter your email address");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Something went wrong");
      // The API deliberately answers the same way whether or not the account
      // exists, so the UI must not imply the address was found.
      setSent(true);
    } catch (err: any) {
      toast.error(err.message || "Could not send the reset email");
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <AuthShell title="Check your email." lead={<>If there is an account for <strong className="font-bold [overflow-wrap:anywhere]">{email}</strong>, a reset link is on its way.</>}>
        <p className="text-lg text-body">It can take a minute to arrive. Look in spam too.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/login" className={btn()}>Back to sign in</Link>
          <button type="button" onClick={() => { setSent(false); setEmail(""); }} className={btn({ tone: "soft" })}>Try another email</button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Forgot your password?" lead="Enter the email you signed up with and we'll send you a link to set a new one.">
      <form className="space-y-5" onSubmit={handleSubmit}>
        <div>
          <Label htmlFor="email" className="mb-2">Email</Label>
          <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
        </div>
        <button type="submit" disabled={loading} className={cn(btn({ size: "lg" }), "w-full")}>
          <Busy on={loading} label="Sending">Send me the link</Busy>
        </button>
      </form>
      <p className="mt-6 text-body">
        Remembered it? <Link href="/login" className="font-bold text-accent-link underline-offset-4 hover:underline">Sign in</Link>
      </p>
    </AuthShell>
  );
}
