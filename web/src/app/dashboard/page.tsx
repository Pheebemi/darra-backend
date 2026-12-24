"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";

/** Sends people to the dashboard that fits their account. */
export default function DashboardRedirect() {
  const { user, initialized } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!initialized) return;
    if (!user) router.push("/login");
    else router.replace((user.user_type || "buyer").toLowerCase() === "seller" ? "/dashboard/seller" : "/dashboard/buyer");
  }, [user, initialized, router]);

  return <div className="min-h-svh bg-brand-600" />;
}
