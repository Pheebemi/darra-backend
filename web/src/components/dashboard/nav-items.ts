import {
  ClipboardCheck, House, Library, Package, Plus, QrCode, Settings, ShoppingBag,
  ShoppingCart, Store, Tag, TicketCheck, Wallet, ReceiptText,
} from "lucide-react";

export interface NavItem {
  title: string;
  /** Shorter name for the phone's tab bar. */
  short?: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Shown in the phone's tab bar; everything else is under More. */
  tab?: boolean;
}

export const SELLER_NAV: NavItem[] = [
  { title: "Home", href: "/dashboard/seller", icon: House, tab: true },
  { title: "Products", href: "/dashboard/seller/inventory", icon: Package, tab: true },
  { title: "Add a product", href: "/dashboard/seller/create-event", icon: Plus },
  { title: "Orders", href: "/dashboard/seller/orders", icon: ReceiptText, tab: true },
  { title: "Buyers", href: "/dashboard/seller/tickets", icon: TicketCheck },
  { title: "Scan tickets", short: "Scan", href: "/dashboard/seller/verify-tickets", icon: QrCode, tab: true },
  { title: "Attendance", href: "/dashboard/seller/attendance", icon: ClipboardCheck },
  { title: "Discounts", href: "/dashboard/seller/discounts", icon: Tag },
  { title: "Earnings", href: "/dashboard/seller/earnings", icon: Wallet },
  { title: "My store", href: "/dashboard/seller/store", icon: Store },
  { title: "Settings", href: "/dashboard/seller/settings", icon: Settings },
];

export const BUYER_NAV: NavItem[] = [
  { title: "Home", href: "/dashboard/buyer", icon: House, tab: true },
  { title: "My library", short: "Library", href: "/dashboard/buyer/library", icon: Library, tab: true },
  { title: "Browse", href: "/products", icon: ShoppingBag, tab: true },
  { title: "Cart", href: "/cart", icon: ShoppingCart, tab: true },
  { title: "Settings", href: "/dashboard/buyer/settings", icon: Settings },
];

export const isActive = (pathname: string, href: string) =>
  pathname === href ||
  (href !== "/dashboard/seller" && href !== "/dashboard/buyer" && pathname.startsWith(`${href}/`));
