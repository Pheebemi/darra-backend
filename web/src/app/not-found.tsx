import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Band, btn, Title } from "@/components/kit";
import { Flat } from "@/components/objects/flat";
import o from "@/components/objects/objects.module.css";
import { cn } from "@/lib/utils";

export default function NotFound() {
  return (
    <Band className="grid min-h-[92svh] items-center gap-10 pb-14 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <div>
        <Title>Nothing here.</Title>
        <p className="mt-6 max-w-md text-lg font-medium leading-snug sm:text-xl">
          The link may be broken, or the page has moved.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/products" className={btn({ tone: "white", size: "lg" })}>Browse Darra <ArrowRight /></Link>
          <Link href="/" className={btn({ tone: "line", size: "lg" })}>Go home</Link>
        </div>
      </div>
      <div aria-hidden="true" className={cn(o.slot, "h-72 rotate-6 md:h-[min(62svh,560px)]")}>
        <Flat art={{ title: "404", cover: null, when: "Page not found", where: "" }} shape="ticket" />
      </div>
    </Band>
  );
}
