"use client";
import { usePathname } from "next/navigation";
import { FeaturedBar } from "@/components/featured-bar";
import { Footer, Nav } from "@/components/site/chrome";
import { SupportChat } from "@/components/support-chat";

export function LayoutWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  // The dashboard has its own navigation, and the support button would sit on
  // top of it.
  if (pathname.startsWith("/dashboard")) return <>{children}</>;

  return (
    <>
      <FeaturedBar />
      <Nav />
      {/* The top padding clears the floating nav. Pages that open with a
          coloured band pull it back up behind the nav (see Band in kit.tsx). */}
      <main className="min-h-[70svh] pt-24">{children}</main>
      <Footer />
      <SupportChat />
    </>
  );
}
