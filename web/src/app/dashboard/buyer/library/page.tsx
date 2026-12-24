"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, QrCode, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { DashboardPage, Filters, Loading, Status } from "@/components/dashboard/dashboard-layout";
import { Busy, Empty, H2, btn } from "@/components/kit";
import { Stand, shelves } from "@/components/objects/shelf";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useAuth } from "@/lib/auth/auth-context";
import { day, shapeOf } from "@/lib/product";
import { cn, getImageUrl } from "@/lib/utils";

interface EventTicket {
  id: number;
  ticket_id: string;
  ticket_png_url: string | null;
  qr_code_url: string | null;
  is_used: boolean;
  created_at: string;
}

interface LibraryItem {
  id: number;
  product: {
    id: number;
    title: string;
    description: string;
    price: number;
    product_type: string;
    cover_image_url?: string;
    has_file?: boolean;
    // Legacy field: older backends still send file_url. Kept only so the
    // Download button keeps working if the frontend deploys before the API.
    file_url?: string;
    created_at: string;
  };
  quantity: number;
  added_at: string;
  event_tickets?: EventTicket[];
}

type Filter = "all" | "products" | "access";

/** One ticket: its real QR code in the list, and the full ticket when opened. */
function TicketRow({ title, ticket }: { title: string; ticket: EventTicket }) {
  const qr = getImageUrl(ticket.qr_code_url);
  const full = getImageUrl(ticket.ticket_png_url);
  return (
    <li className="flex gap-4 rounded-[28px] bg-surface p-4 sm:gap-6 sm:p-5">
      <span className={cn("grid size-28 shrink-0 place-items-center rounded-2xl bg-white p-2 sm:size-36", ticket.is_used && "opacity-40")}>
        {qr ? <img src={qr} alt={`QR code for ${title}`} className="h-full w-full object-contain" /> : <QrCode className="size-14 text-[#4B5563]" />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-start">
        <Status tone={ticket.is_used ? "plain" : "good"}>{ticket.is_used ? "Used" : "Ready to use"}</Status>
        <p className="mt-2 line-clamp-2 text-xl font-bold leading-tight tracking-tight text-ink sm:text-2xl">{title}</p>
        <p className="mt-1 text-body">Bought {day(ticket.created_at)}</p>
        <Dialog>
          <DialogTrigger asChild>
            <button type="button" className={cn(btn({ size: "sm" }), "mt-4")}>Open ticket</button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>{ticket.is_used ? "This ticket has already been scanned." : "Show this at the gate. Turn your screen brightness up."}</DialogDescription>
            </DialogHeader>
            {full || qr
              ? <img src={full || qr} alt="Your ticket" className={cn("mx-auto h-auto rounded-2xl bg-white", full ? "w-full" : "w-64 p-3")} />
              : <p className="rounded-2xl bg-warn-soft p-5 font-bold text-warn">Your ticket picture is still being made. Come back in a minute.</p>}
            <p className="text-center font-mono text-sm text-body [overflow-wrap:anywhere]">{ticket.ticket_id}</p>
            {(full || qr) && (
              <a href={full || qr} target="_blank" rel="noopener noreferrer" className={btn({ tone: "soft" })}><Download /> Open to save</a>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </li>
  );
}

export default function BuyerLibraryPage() {
  const { isAuthenticated } = useAuth();
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");
  const [downloading, setDownloading] = useState<number | null>(null);

  const handleDownload = async (url: string, filename: string, id: number) => {
    setDownloading(id);
    try {
      const res = await fetch(url);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.message || "Download failed");
        return;
      }
      const blob = await res.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      // The server knows the real file name, extension included.
      const named = res.headers.get("Content-Disposition")?.match(/filename="?([^";]+)"?/)?.[1];
      link.download = named || filename;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch {
      toast.error("Download failed. Please try again.");
    } finally {
      setDownloading(null);
    }
  };

  useEffect(() => {
    if (isAuthenticated) fetchLibrary();
  }, [isAuthenticated]);

  const fetchLibrary = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/payments/library");
      if (!res.ok) throw new Error("Failed to fetch library");
      const data = await res.json();
      setItems(data.results || data);
    } catch (error: any) {
      toast.error(error.message || "Failed to load library");
    } finally {
      setLoading(false);
    }
  };

  const accessItems = items.filter((i) => i.product.product_type === "event" && i.event_tickets?.length);
  const downloadItems = items.filter((i) => i.product.product_type !== "event" || !i.event_tickets?.length);
  const ticketCount = accessItems.reduce((n, i) => n + (i.event_tickets?.length ?? 0), 0);
  const both = accessItems.length > 0 && downloadItems.length > 0;

  return (
    <DashboardPage
      role="buyer" title="My library"
      actions={<Link href="/products" className={btn({ tone: "soft", size: "lg" })}><ShoppingBag /> Browse</Link>}
    >
      {loading ? <Loading /> : items.length === 0 ? (
        <Empty title="Nothing here yet." action={<Link href="/products" className={btn()}>Find something</Link>}>
          Everything you buy lands here, ready to download or show at the gate.
        </Empty>
      ) : (
        <>
          {both && (
            <div className="mb-10">
              <Filters label="Show" value={filter} onChange={setFilter} options={[
                { id: "all", label: "Everything" },
                { id: "access", label: `Tickets (${ticketCount})` },
                { id: "products", label: `Downloads (${downloadItems.length})` },
              ]} />
            </div>
          )}

          {accessItems.length > 0 && filter !== "products" && (
            <section className="mb-16">
              <H2 className="mb-6">Tickets</H2>
              <ul className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {accessItems.flatMap((item) => item.event_tickets!.map((t) => <TicketRow key={t.id} title={item.product.title} ticket={t} />))}
              </ul>
            </section>
          )}

          {downloadItems.length > 0 && filter !== "access" && (
            <section>
              <H2 className="mb-9">Downloads</H2>
              <ul className={shelves}>
                {downloadItems.map((item) => {
                  const hasFile = item.product.has_file ?? Boolean(item.product.file_url);
                  return (
                    <Stand key={item.id} art={{ title: item.product.title, cover: getImageUrl(item.product.cover_image_url) || null }} shape={item.product.product_type === "event" ? "card" : shapeOf(item.product.product_type)}>
                      <p className="mt-9 line-clamp-2 text-lg font-bold leading-tight tracking-tight text-ink">{item.product.title}</p>
                      <p className="mb-4 mt-1 text-body">Bought {day(item.added_at)}</p>
                      <button
                        type="button" disabled={!hasFile || downloading === item.id} className={cn(btn({ size: "sm" }), "mt-auto self-start")}
                        onClick={() => handleDownload(`/api/payments/library/${item.id}/download`, item.product.title, item.id)}
                      >
                        {hasFile ? <Busy on={downloading === item.id} label="Downloading"><Download /> Download</Busy> : "No file yet"}
                      </button>
                    </Stand>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}
    </DashboardPage>
  );
}
