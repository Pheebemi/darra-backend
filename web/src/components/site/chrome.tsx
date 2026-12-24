"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, Search, ShoppingCart, X } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { useAuth } from "@/lib/auth/auth-context";
import { useCart } from "@/lib/cart/cart-context";

const LINKS = [
  { label: "Browse", href: "/products" },
  { label: "Events", href: "/products?type=event" },
  { label: "Stores", href: "/stores" },
];

export function Nav() {
  const { user, isAuthenticated, logout, initialized } = useAuth();
  const { getItemCount } = useCart();
  const count = getItemCount();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const dashboard = (user?.user_type || "buyer").toLowerCase() === "seller" ? "/dashboard/seller" : "/dashboard/buyer";

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.documentElement.style.overflow = "hidden";
    addEventListener("keydown", key);
    return () => {
      document.documentElement.style.overflow = "";
      removeEventListener("keydown", key);
    };
  }, [open]);

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setOpen(false);
    router.push(`/products?search=${encodeURIComponent(query.trim())}`);
  };

  const field = (id: string, cls: string) => (
    <form onSubmit={search} role="search" className={`relative ${cls}`}>
      <label htmlFor={id} className="sr-only">Search Darra</label>
      <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 opacity-60" />
      <input
        id={id} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search Darra" enterKeyHint="search"
        className="h-11 w-full rounded-full bg-black/5 pl-11 pr-4 text-base outline-none placeholder:text-current placeholder:opacity-60 focus-visible:ring-2 focus-visible:ring-brand-500 dark:bg-white/10"
      />
    </form>
  );

  const link = "rounded-full px-4 py-2.5 text-[0.9375rem] font-semibold transition-colors hover:bg-brand-soft hover:text-accent-link";
  const cart = (
    <Link href="/cart" aria-label={count ? `Cart, ${count} items` : "Cart"} className="relative grid h-11 w-11 place-items-center rounded-full transition-colors hover:bg-brand-soft hover:text-accent-link">
      <ShoppingCart className="h-5 w-5" />
      {count > 0 && (
        <span className="absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-brand-500 px-1 text-xs font-bold text-white">{count}</span>
      )}
    </Link>
  );

  return (
    <>
      {/* No height of its own, so it floats over the page, and scrolls up to the
          top once anything above it (the partner strip) has gone. */}
      <div className="sticky top-0 z-[900] h-0">
      <header className="absolute inset-x-3 top-3 flex h-16 items-center gap-1 rounded-full bg-surface pl-3 pr-2.5 text-ink shadow-[0_10px_30px_rgb(6_14_83/0.18)] dark:ring-1 dark:ring-white/10 md:inset-x-[max(1.25rem,calc(5vw-1rem))]">
        <Link href="/" className="mr-auto flex items-center gap-2.5 rounded-full pr-3 md:mr-4">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-white">
            <img src="/logo.svg" alt="" className="h-8 w-auto" />
          </span>
          <span className="text-xl font-extrabold tracking-tight">Darra</span>
        </Link>
        <nav aria-label="Main" className="hidden items-center md:flex">
          {LINKS.map((l) => <Link key={l.label} href={l.href} className={link}>{l.label}</Link>)}
        </nav>
        {field("nav-search", "mx-3 hidden max-w-md flex-1 md:block lg:ml-auto")}
        <span className="hidden md:block"><ThemeToggle /></span>
        {isAuthenticated && cart}
        {initialized && (
          <Link
            href={isAuthenticated ? dashboard : "/login"}
            className="hidden h-11 items-center whitespace-nowrap rounded-full bg-brand-500 px-6 text-[0.9375rem] font-bold text-white transition-colors hover:bg-brand-600 md:inline-flex"
          >
            {isAuthenticated ? "Dashboard" : "Sign in"}
          </Link>
        )}
        <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-label="Open menu" className="grid h-11 w-11 place-items-center rounded-full bg-brand-500 text-white md:hidden">
          <Menu className="h-5 w-5" />
        </button>
      </header>
      </div>

      {open && (
        <div role="dialog" aria-modal="true" aria-label="Menu" className="fixed inset-0 z-[1001] flex flex-col overflow-y-auto bg-brand-600 p-5 text-white md:hidden">
          <div className="flex items-center justify-between">
            <span className="text-xl font-extrabold tracking-tight">Darra</span>
            <button type="button" autoFocus onClick={() => setOpen(false)} aria-label="Close menu" className="grid h-11 w-11 place-items-center rounded-full bg-white text-ink-dark">
              <X className="h-5 w-5" />
            </button>
          </div>
          {field("menu-search", "mt-6 [&_input]:bg-white/15 [&_input]:focus-visible:ring-white")}
          <nav aria-label="Menu" className="mt-8 flex flex-col text-5xl font-extrabold leading-[1.25] tracking-[-0.04em]">
            {[
              ...LINKS,
              ...(isAuthenticated
                ? [{ label: "My Library", href: "/dashboard/buyer/library" }, { label: "Dashboard", href: dashboard }]
                : [{ label: "Start selling", href: "/register" }]),
            ].map((l) => <Link key={l.label} href={l.href} onClick={() => setOpen(false)}>{l.label}</Link>)}
          </nav>
          <div className="mt-auto flex items-center justify-between pt-10">
            {isAuthenticated ? (
              <button type="button" onClick={() => { logout(); setOpen(false); }} className="min-h-11 text-lg font-bold underline underline-offset-4">Log out</button>
            ) : (
              <Link href="/login" onClick={() => setOpen(false)} className="inline-flex h-14 items-center rounded-full bg-white px-8 text-lg font-bold text-ink-dark">Sign in</Link>
            )}
            <ThemeToggle className="p-3 text-white hover:bg-white/15 hover:text-white" />
          </div>
        </div>
      )}
    </>
  );
}

const FOOTER = [
  { title: "Shop", links: [["Browse products", "/products"], ["Browse stores", "/stores"], ["My library", "/dashboard/buyer/library"]] },
  { title: "Sell", links: [["Open a store", "/register"], ["Seller dashboard", "/dashboard/seller"]] },
  { title: "Help", links: [["Questions and answers", "/faq"], ["Terms", "/terms"], ["Privacy", "/privacy"]] },
];

export function Footer() {
  return (
    <footer className="overflow-hidden bg-ink-dark px-5 pt-20 text-white sm:px-[5vw]">
      <div className="grid grid-cols-2 gap-10 md:grid-cols-[2fr_1fr_1fr_1fr]">
        <p className="col-span-2 max-w-sm text-2xl font-bold leading-snug tracking-tight md:col-span-1">
          Buy it, download it, or show it at the gate.
        </p>
        {FOOTER.map((g) => (
          <div key={g.title}>
            <p className="mb-3 font-bold">{g.title}</p>
            <ul>
              {g.links.map(([label, href]) => (
                <li key={href}><Link href={href} className="inline-block py-1.5 text-brand-200 transition-colors hover:text-white">{label}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-16 text-sm text-brand-200">© {new Date().getFullYear()} Darra</p>
      <p aria-hidden="true" className="-mb-[0.26em] mt-2 select-none text-[33vw] font-extrabold leading-none tracking-[-0.07em] text-brand-500">Darra</p>
    </footer>
  );
}
