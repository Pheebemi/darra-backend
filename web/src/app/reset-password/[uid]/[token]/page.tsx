"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Busy, btn } from "@/components/kit";
import { AuthShell } from "@/components/site/auth-shell";
import { Checks, PasswordField } from "@/components/site/password-field";
import { cn } from "@/lib/utils";

export default function ResetPasswordPage() {
  const params = useParams();
  const router = useRouter();
  const uid = params?.uid as string;
  const token = params?.token as string;

  const [checking, setChecking] = useState(true);
  const [linkValid, setLinkValid] = useState(false);
  const [email, setEmail] = useState("");

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  // Check the link before showing the form, so an expired link says so up
  // front instead of after the user has typed a new password twice.
  useEffect(() => {
    if (!uid || !token) return;
    (async () => {
      try {
        const res = await fetch(`/api/auth/password-reset/${uid}/${token}`);
        const data = await res.json();
        setLinkValid(res.ok && data.valid);
        setEmail(data.email || "");
      } catch {
        setLinkValid(false);
      } finally {
        setChecking(false);
      }
    })();
  }, [uid, token]);

  const rules = [
    { label: "At least 8 characters", ok: password.length >= 8 },
    { label: "Not entirely numbers", ok: !/^\d+$/.test(password) && password.length > 0 },
    { label: "Both passwords match", ok: password.length > 0 && password === confirm },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      toast.error("Passwords do not match");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/auth/password-reset/${uid}/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not reset your password");

      setDone(true);
      setTimeout(() => router.push("/login"), 2500);
    } catch (err: any) {
      toast.error(err.message || "Could not reset your password");
    } finally {
      setSaving(false);
    }
  };

  if (checking) {
    return <AuthShell title="One moment."><p className="text-lg text-body">Checking your link…</p></AuthShell>;
  }

  if (!linkValid) {
    return (
      <AuthShell title="That link has expired." lead="A reset link works once and only for a few hours.">
        <Link href="/forgot-password" className={cn(btn({ size: "lg" }), "w-full")}>Send me a new link</Link>
      </AuthShell>
    );
  }

  if (done) {
    return (
      <AuthShell title="Password changed." lead="Taking you to sign in with the new one.">
        <Link href="/login" className={cn(btn({ size: "lg" }), "w-full")}>Sign in now</Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Set a new password." lead={email ? <>For <strong className="font-bold [overflow-wrap:anywhere]">{email}</strong></> : undefined}>
      <form className="space-y-5" onSubmit={handleSubmit}>
        <PasswordField id="password" label="New password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <div>
          <PasswordField id="confirm" label="New password again" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          <Checks items={rules} />
        </div>
        <button type="submit" disabled={saving || !rules.every((r) => r.ok)} className={cn(btn({ size: "lg" }), "w-full")}>
          <Busy on={saving} label="Saving">Change password</Busy>
        </button>
      </form>
    </AuthShell>
  );
}
