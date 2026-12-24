"use client";
import { useState } from "react";
import Link from "next/link";
import { Busy, btn } from "@/components/kit";
import { AuthShell } from "@/components/site/auth-shell";
import { PasswordField } from "@/components/site/password-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth/auth-context";
import { cn } from "@/lib/utils";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { login, isLoading } = useAuth();

  return (
    <AuthShell title="Welcome back.">
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          // The error has already been shown as a toast.
          try { await login(email, password); } catch {}
        }}
      >
        <div>
          <Label htmlFor="email" className="mb-2">Email</Label>
          <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} disabled={isLoading} />
        </div>
        <PasswordField
          id="password" label="Password" autoComplete="current-password" value={password}
          onChange={(e) => setPassword(e.target.value)} disabled={isLoading}
          aside={<Link href="/forgot-password" className="font-bold text-accent-link underline-offset-4 hover:underline">Forgot it?</Link>}
        />
        <button type="submit" disabled={isLoading} className={cn(btn({ size: "lg" }), "w-full")}>
          <Busy on={isLoading} label="Signing in">Sign in</Busy>
        </button>
      </form>
      <p className="mt-6 text-body">
        New here? <Link href="/register" className="font-bold text-accent-link underline-offset-4 hover:underline">Create an account</Link>
      </p>
    </AuthShell>
  );
}
