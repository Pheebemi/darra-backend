"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, Ellipsis, LogOut, X } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { useAuth } from "@/lib/auth/auth-context";
import { cn } from "@/lib/utils";
import { BUYER_NAV, SELLER_NAV, isActive, type NavItem } from "./nav-items";

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-white">
      <span className="grid size-10 place-items-center rounded-full bg-white"><img src="/logo.svg" alt="" className="h-7 w-auto" /></span>
      Darra
    </Link>
  );
}

const linkClass = (on: boolean) =>
  cn("flex min-h-11 items-center gap-3.5 rounded-full px-4 text-[1.0625rem] font-bold transition-colors [&_svg]:size-5 [&_svg]:shrink-0",
    on ? "bg-white text-ink-dark" : "text-white hover:bg-white/15");

function More({ items, onClose }: { items: NavItem[]; onClose: () => void }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.documentElement.style.overflow = "hidden";
    addEventListener("keydown", key);
    return () => { document.documentElement.style.overflow = ""; removeEventListener("keydown", key); };
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label="All pages" className="fixed inset-0 z-[940] flex flex-col overflow-y-auto bg-brand-600 p-5 text-white md:hidden">
      <div className="flex items-center justify-between">
        <Logo />
        <button type="button" autoFocus onClick={onClose} aria-label="Close" className="grid size-11 place-items-center rounded-full bg-white text-ink-dark"><X className="size-5" /></button>
      </div>
      <nav aria-label="All pages" className="mt-7 grid grid-cols-1">
        {items.map((item) => (
          <Link key={item.href} href={item.href} onClick={onClose} aria-current={isActive(pathname, item.href) ? "page" : undefined}
            className="flex items-center gap-4 py-2 text-[1.75rem] font-extrabold leading-tight tracking-[-0.035em] aria-[current]:underline aria-[current]:decoration-4 aria-[current]:underline-offset-8">
            <item.icon className="size-6 shrink-0" /> {item.title}
          </Link>
        ))}
      </nav>
      <div className="mt-auto flex items-center justify-between gap-4 pt-10">
        <p className="min-w-0 text-brand-100">
          <span className="block truncate font-bold text-white">{user?.full_name}</span>
          <span className="block truncate">{user?.email}</span>
        </p>
        <div className="flex shrink-0 items-center">
          <ThemeToggle className="p-3 text-white hover:bg-white/15 hover:text-white" />
          <button type="button" onClick={() => { onClose(); logout(); }} className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 font-bold hover:bg-white/15"><LogOut className="size-5" /> Log out</button>
        </div>
      </div>
    </div>
  );
}

/**
 * The frame every dashboard page sits in: blue all round, with the page as one
 * large panel. Wide screens get the menu down the side; phones get tabs along
 * the bottom.
 */
export function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [more, setMore] = useState(false);
  // The address says which side you are on before the profile has loaded.
  const seller = pathname.startsWith("/dashboard/seller");
  const items = seller ? SELLER_NAV : BUYER_NAV;
  const tabs = items.filter((i) => i.tab);

  return (
    <div className="min-h-svh bg-brand-600 md:grid md:grid-cols-[256px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-svh flex-col overflow-y-auto p-4 pr-3 md:flex">
        <div className="px-2 pb-6 pt-2"><Logo /></div>
        <nav aria-label="Dashboard" className="space-y-0.5">
          {items.map((item) => {
            const on = isActive(pathname, item.href);
            return <Link key={item.href} href={item.href} aria-current={on ? "page" : undefined} className={linkClass(on)}><item.icon /> {item.title}</Link>;
          })}
        </nav>
        <div className="mt-auto pt-8">
          <p className="px-4 pb-2 text-brand-100">
            <span className="block truncate font-bold text-white">{user?.full_name || " "}</span>
            <span className="block truncate text-[0.9375rem]">{user?.email || " "}</span>
          </p>
          <div className="flex items-center justify-between">
            <button type="button" onClick={logout} className={linkClass(false)}><LogOut /> Log out</button>
            <ThemeToggle className="p-3 text-white hover:bg-white/15 hover:text-white" />
          </div>
        </div>
      </aside>

      <div className="flex min-h-svh min-w-0 flex-col md:py-3 md:pr-3">
        <header className="flex h-16 items-center justify-between px-4 md:hidden">
          <Logo />
          <ThemeToggle className="p-3 text-white hover:bg-white/15 hover:text-white" />
        </header>
        <main className="min-w-0 flex-1 rounded-t-[28px] bg-page px-5 pb-32 pt-8 md:rounded-[32px] md:px-[3.5vw] md:pb-16 md:pt-12">{children}</main>
      </div>

      <nav aria-label="Dashboard" className="fixed inset-x-0 bottom-0 z-[899] grid auto-cols-fr grid-flow-col bg-brand-600 px-1.5 pt-1.5 text-white md:hidden" style={{ paddingBottom: "max(6px, env(safe-area-inset-bottom))" }}>
        {tabs.map((item) => {
          const on = isActive(pathname, item.href);
          return (
            <Link key={item.href} href={item.href} aria-current={on ? "page" : undefined}
              className={cn("flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl text-[0.8125rem] font-bold", on && "bg-white text-ink-dark")}>
              <item.icon className="size-5" /> {item.short ?? item.title}
            </Link>
          );
        })}
        <button type="button" onClick={() => setMore(true)} aria-expanded={more} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl text-[0.8125rem] font-bold">
          <Ellipsis className="size-5" /> More
        </button>
      </nav>
      {more && <More items={items} onClose={() => setMore(false)} />}
    </div>
  );
}

/**
 * A dashboard page: checks who is signed in, then shows the title and content.
 * Until that is known it shows the frame, so nothing private flashes up.
 */
export function DashboardPage({ role, title, lead, actions, back, narrow, children }: {
  role: "buyer" | "seller";
  title: string;
  lead?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
  /** For forms, which read badly at full width. */
  narrow?: boolean;
  children: React.ReactNode;
}) {
  const { user, isAuthenticated, initialized } = useAuth();
  const router = useRouter();
  const type = (user?.user_type || "buyer").toLowerCase();
  const allowed = initialized && isAuthenticated && (role === "buyer" ? type !== "seller" : type === "seller");

  useEffect(() => {
    if (!initialized) return;
    if (!isAuthenticated) router.push("/login");
    else if (!allowed) router.replace(type === "seller" ? "/dashboard/seller" : "/dashboard/buyer");
  }, [initialized, isAuthenticated, allowed, type, router]);

  return (
    <DashboardLayout>
      <div className={cn("mx-auto", narrow ? "max-w-3xl" : "max-w-[1240px]")}>
        {back && (
          <Link href={back.href} className="-ml-3 mb-4 inline-flex min-h-11 items-center gap-2 rounded-full px-3 font-bold text-accent-link hover:bg-brand-softer">
            <ArrowLeft className="size-5" /> {back.label}
          </Link>
        )}
        <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-5 md:mb-12">
          <div className="min-w-0">
            <h1 className="text-[clamp(2.5rem,5.4vw,5rem)] font-extrabold leading-[0.92] tracking-[-0.055em] text-ink [overflow-wrap:anywhere]">{title}</h1>
            {lead && <p className="mt-3 max-w-2xl text-lg leading-snug text-body">{lead}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2.5">{actions}</div>}
        </div>
        {allowed ? children : <Loading />}
      </div>
    </DashboardLayout>
  );
}

/** Grey rows while something loads. */
export function Loading({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-3">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-20 animate-pulse rounded-[20px] bg-brand-softer" />)}
    </div>
  );
}

/** One figure, set large. A row of these replaces a row of little cards. */
export function Figure({ label, value, note, loading }: { label: string; value: React.ReactNode; note?: React.ReactNode; loading?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-lg text-body">{label}</p>
      {loading
        ? <div className="mt-2 h-12 w-32 animate-pulse rounded-xl bg-brand-softer" />
        : <p className="mt-1 text-[clamp(2.25rem,3.6vw,3.5rem)] font-extrabold leading-none tracking-[-0.05em] tabular-nums text-ink [overflow-wrap:anywhere]">{value}</p>}
      {note && <p className="mt-2 text-body">{note}</p>}
    </div>
  );
}

const STATUS = {
  good: "bg-ok-soft text-ok",
  wait: "bg-warn-soft text-warn",
  bad: "bg-err-soft text-err",
  plain: "bg-brand-softer text-ink",
};
export function Status({ tone, children }: { tone: keyof typeof STATUS; children: React.ReactNode }) {
  return <span className={cn("inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-3 py-1 text-[0.9375rem] font-bold tracking-normal", STATUS[tone])}>{children}</span>;
}

/** Filter buttons above a list. */
export function Filters<T extends string>({ value, onChange, options, label }: {
  value: T; onChange: (v: T) => void; options: readonly { id: T; label: string }[]; label: string;
}) {
  return (
    <div role="group" aria-label={label} className="-mx-5 flex gap-1.5 overflow-x-auto px-5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}
          className={cn("min-h-11 shrink-0 rounded-full px-5 font-bold transition-colors", value === o.id ? "bg-ink text-page" : "bg-brand-softer text-ink hover:bg-brand-500 hover:text-white")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A list with a rule between rows. */
export function Rows({ children, className }: { children: React.ReactNode; className?: string }) {
  return <ul className={cn("border-t-2 border-line-strong [&>li]:border-b-2 [&>li]:border-line-strong", className)}>{children}</ul>;
}
