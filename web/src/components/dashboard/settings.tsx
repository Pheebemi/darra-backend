"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { Busy, Panel, btn } from "@/components/kit";
import { PasswordField } from "@/components/site/password-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/lib/api/errors";
import { useAuth } from "@/lib/auth/auth-context";
import { DashboardPage, Loading, Rows } from "./dashboard-layout";

// Buyers and sellers have the same settings pages, bar the store name and bank
// details, so both sets of routes use these.

type Role = "buyer" | "seller";
const home = (role: Role) => `/dashboard/${role}/settings`;
const back = (role: Role) => ({ href: home(role), label: "Settings" });

export function SettingsHome({ role }: { role: Role }) {
  const items = [
    ...(role === "seller" ? [{ title: "Bank details", text: "Where your payouts go", href: `${home(role)}/bank-details` }] : []),
    { title: "Profile", text: role === "seller" ? "Your name and your store's name" : "Your name", href: `${home(role)}/profile` },
    { title: "Password", text: "Change the one you sign in with", href: `${home(role)}/security` },
    { title: "Help", text: "Common questions, and how to reach us", href: "/faq" },
  ];
  return (
    <DashboardPage role={role} title="Settings">
      <Rows>
        {items.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="group flex items-center justify-between gap-6 py-6">
              <span className="min-w-0 transition-transform duration-300 ease-out group-hover:translate-x-2">
                <span className="block text-2xl font-extrabold tracking-[-0.03em] text-ink group-hover:text-accent-link sm:text-3xl">{item.title}</span>
                <span className="mt-1 block text-lg text-body">{item.text}</span>
              </span>
              <ArrowRight className="size-7 shrink-0 text-accent-link" />
            </Link>
          </li>
        ))}
      </Rows>
    </DashboardPage>
  );
}

export function ProfileSettings({ role }: { role: Role }) {
  const { isAuthenticated, fetchProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [brandName, setBrandName] = useState("");

  useEffect(() => {
    if (!isAuthenticated) return;
    fetch("/api/auth/profile")
      .then((res) => { if (!res.ok) throw new Error(); return res.json(); })
      .then((data) => { setFullName(data.full_name || ""); setEmail(data.email || ""); setBrandName(data.brand_name || ""); })
      .catch(() => toast.error("Failed to load profile"))
      .finally(() => setLoading(false));
  }, [isAuthenticated]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) { toast.error("Name cannot be empty"); return; }
    if (role === "seller" && !brandName.trim()) { toast.error("Store name cannot be empty"); return; }
    setSaving(true);
    try {
      const res = await fetch("/api/auth/profile/update", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ full_name: fullName, ...(role === "seller" && { brand_name: brandName }) }),
      });
      if (!res.ok) throw new Error((await res.json()).message || "Failed");
      toast.success("Profile saved.");
      await fetchProfile();
    } catch (err) {
      toast.error(errorMessage(err, "Failed to update profile"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardPage role={role} title="Profile" back={back(role)} narrow>
      {loading ? <Loading rows={3} /> : (
        <Panel>
          <form onSubmit={save} className="space-y-6">
            <div>
              <Label htmlFor="full_name" className="mb-2">Full name</Label>
              <Input id="full_name" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            {role === "seller" && (
              <div>
                <Label htmlFor="brand_name" className="mb-2">Store name</Label>
                <Input id="brand_name" value={brandName} onChange={(e) => setBrandName(e.target.value)} />
                <p className="mt-2 text-body">Buyers see this on your store and products.</p>
              </div>
            )}
            <div>
              <Label htmlFor="email" className="mb-2">Email</Label>
              <Input id="email" value={email} disabled />
              <p className="mt-2 text-body">Your email can&apos;t be changed.</p>
            </div>
            <button type="submit" disabled={saving} className={btn()}><Busy on={saving} label="Saving">Save</Busy></button>
          </form>
        </Panel>
      )}
    </DashboardPage>
  );
}

export function PasswordSettings({ role }: { role: Role }) {
  const [saving, setSaving] = useState(false);
  const [now, setNow] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!now || !next || !again) { toast.error("Please fill in all fields"); return; }
    if (next !== again) { toast.error("New passwords do not match"); return; }
    if (next.length < 8) { toast.error("Password must be at least 8 characters"); return; }
    setSaving(true);
    try {
      const res = await fetch("/api/auth/update-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ old_password: now, new_password: next }),
      });
      if (!res.ok) throw new Error((await res.json()).message || "Failed");
      toast.success("Password changed.");
      setNow(""); setNext(""); setAgain("");
    } catch (err) {
      toast.error(errorMessage(err, "Failed to update password"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardPage role={role} title="Password" back={back(role)} narrow>
      <Panel>
        <form onSubmit={save} className="space-y-6">
          <PasswordField id="old_password" label="Current password" autoComplete="current-password" value={now} onChange={(e) => setNow(e.target.value)} />
          <PasswordField id="new_password" label="New password" autoComplete="new-password" placeholder="At least 8 characters" value={next} onChange={(e) => setNext(e.target.value)} />
          <PasswordField id="confirm_password" label="New password again" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
          <button type="submit" disabled={saving} className={btn()}><Busy on={saving} label="Saving">Change password</Busy></button>
        </form>
      </Panel>
    </DashboardPage>
  );
}
