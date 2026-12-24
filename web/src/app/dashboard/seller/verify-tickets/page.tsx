"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Html5Qrcode } from "html5-qrcode";
import { Camera, Check, Keyboard, X } from "lucide-react";
import { toast } from "sonner";
import { DashboardPage } from "@/components/dashboard/dashboard-layout";
import { Busy, btn } from "@/components/kit";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/api/errors";
import { moment, naira } from "@/lib/product";
import { cn } from "@/lib/utils";

interface TicketBuyer {
  full_name: string;
  email: string;
}

interface TicketEvent {
  title: string;
  event_date: string;
  description?: string;
}

interface TicketVerifier {
  full_name: string;
}

interface TicketDetails {
  ticket_id: string;
  buyer: TicketBuyer;
  event: TicketEvent;
  quantity: number;
  is_used: boolean;
  used_at: string | null;
  verified_by: TicketVerifier | null;
  verified_at: string | null;
  created_at: string;
  purchase_reference: string;
  payment_amount: string;
  qr_code_url?: string;
  pdf_ticket_url?: string;
  ticket_tier?: {
    name: string;
    price: string;
    // Seller-named categories have these; older rows fall back to `category`.
    display_name?: string;
    color?: string;
    category?: {
      name: string;
      color: string;
    };
  };
}

export default function VerifyTicketsPage() {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  // The camera reads the same code many times a second; only the first counts.
  const readRef = useRef(false);
  const [scanning, setScanning] = useState(false);
  const [ticket, setTicket] = useState<TicketDetails | null>(null);
  // Tells "we just let them in" apart from "this was used before".
  const [admitted, setAdmitted] = useState(false);
  const [typing, setTyping] = useState(false);
  const [manualId, setManualId] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [loading, setLoading] = useState(false);

  // Let go of the camera when leaving the page.
  useEffect(() => () => { scannerRef.current?.stop().catch(() => {}); }, []);

  const startScanning = async () => {
    try {
      setScanning(true);
      readRef.current = false;

      // Check if camera is available
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        toast.error("Camera is not supported in this browser");
        setScanning(false);
        return;
      }

      // Request camera permissions first
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        // Stop the stream immediately, we just needed permission
        stream.getTracks().forEach((track) => track.stop());
      } catch (permissionError: any) {
        console.error("Camera permission error:", permissionError);
        if (permissionError.name === "NotAllowedError") {
          toast.error(
            "Camera access denied. Please allow camera access in your browser settings and try again."
          );
        } else if (permissionError.name === "NotFoundError") {
          toast.error("No camera found on this device");
        } else {
          toast.error("Failed to access camera. Please check your browser settings.");
        }
        setScanning(false);
        return;
      }

      // Now start the QR scanner
      const scanner = new Html5Qrcode("qr-reader");
      scannerRef.current = scanner;

      await scanner.start(
        { facingMode: "environment" },
        {
          fps: 10,
          qrbox: { width: 250, height: 250 },
        },
        (decodedText) => {
          handleQRCodeScanned(decodedText);
        },
        () => {
          // Fires for every frame with no code in it. Keep looking.
        }
      );
    } catch (error: any) {
      console.error("Error starting scanner:", error);
      
      // Clean up if scanner was created
      if (scannerRef.current) {
        try {
          await scannerRef.current.stop();
        } catch {
          // Ignore stop errors
        }
        scannerRef.current = null;
      }

      // Provide specific error messages
      if (error.name === "NotAllowedError" || error.message?.includes("permission")) {
        toast.error(
          "Camera access denied. Please allow camera access in your browser settings."
        );
      } else if (error.name === "NotFoundError" || error.message?.includes("camera")) {
        toast.error("No camera found on this device");
      } else {
        toast.error(
          error.message || "Failed to start camera. Please check permissions and try again."
        );
      }
      setScanning(false);
    }
  };

  const stopScanning = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
      } catch (error) {
        console.error("Error stopping scanner:", error);
      }
      scannerRef.current = null;
    }
    setScanning(false);
  };

  const handleQRCodeScanned = async (data: string) => {
    if (readRef.current) return;
    readRef.current = true;
    await stopScanning();

    // Tickets carry JSON with the ticket's id. Anything else is tried as an id.
    let id = data;
    try {
      const parsed = JSON.parse(data);
      if (parsed?.ticket_id) id = parsed.ticket_id;
    } catch { /* not JSON */ }
    await find(id);
  };

  const find = async (id: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/seller/tickets/${encodeURIComponent(id)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Ticket not found");
      setAdmitted(false);
      setTicket(data);
      setTyping(false);
      setManualId("");
    } catch (error) {
      toast.error(errorMessage(error, "Couldn't look up that ticket"));
    } finally {
      setLoading(false);
    }
  };

  const admit = async () => {
    if (!ticket) return;
    setVerifying(true);
    try {
      const res = await fetch(`/api/seller/tickets/${encodeURIComponent(ticket.ticket_id)}/verify`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Failed to verify ticket");
      setTicket(data.ticket ?? { ...ticket, is_used: true });
      setAdmitted(true);
    } catch (error) {
      toast.error(errorMessage(error, "Failed to verify ticket"));
    } finally {
      setVerifying(false);
    }
  };

  const next = () => { setTicket(null); setAdmitted(false); startScanning(); };

  const state = !ticket ? null : admitted ? "in" : ticket.is_used ? "used" : "ok";
  const tier = ticket?.ticket_tier && (ticket.ticket_tier.display_name || ticket.ticket_tier.name);

  return (
    <DashboardPage role="seller" title="Scan tickets" actions={<Link href="/dashboard/seller/attendance" className={btn({ tone: "soft" })}>See who&apos;s in</Link>}>
      {ticket && state ? (
        // Read at arm's length in the dark: one word, one colour, one button.
        <section aria-live="assertive" className={cn("rounded-[28px] p-6 sm:p-10", state === "used" ? "bg-[#B3261E] text-white" : state === "in" ? "bg-[#007A1D] text-white" : "bg-brand-600 text-white")}>
          <p className="text-[clamp(3rem,11vw,8.5rem)] font-extrabold leading-[0.88] tracking-[-0.06em]">
            {state === "used" ? "Already used." : state === "in" ? "They're in." : "Good ticket."}
          </p>
          <p className="mt-6 text-3xl font-extrabold leading-tight tracking-[-0.03em] [overflow-wrap:anywhere] sm:text-5xl">{ticket.buyer.full_name || ticket.buyer.email}</p>
          <p className="mt-2 text-xl font-bold sm:text-2xl">{[tier, ticket.quantity > 1 && `for ${ticket.quantity} people`].filter(Boolean).join(", ") || ticket.event.title}</p>
          {state === "used" && (
            <p className="mt-4 text-xl font-medium">
              Scanned{ticket.used_at || ticket.verified_at ? ` ${moment((ticket.used_at || ticket.verified_at)!)}` : " before"}{ticket.verified_by && ` by ${ticket.verified_by.full_name}`}.
            </p>
          )}
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            {state === "ok" && (
              <button type="button" onClick={admit} disabled={verifying} className={cn(btn({ tone: "white", size: "lg" }), "min-h-16 px-10 text-xl")}><Busy on={verifying} label="Letting them in"><Check /> Let them in</Busy></button>
            )}
            <button type="button" onClick={next} disabled={verifying} className={cn(btn({ tone: state === "ok" ? "line" : "white", size: "lg" }), "min-h-16 px-10 text-xl")}><Camera /> Scan the next one</button>
          </div>
          <dl className="mt-9 grid grid-cols-1 gap-x-8 gap-y-3 border-t-2 border-white/30 pt-5 text-lg sm:grid-cols-2">
            {([["Event", ticket.event.title], ["Email", ticket.buyer.email], ["Paid", naira(ticket.payment_amount)], ["Reference", ticket.purchase_reference], ["Ticket", ticket.ticket_id]] as const).filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="min-w-0"><dt className="font-medium">{k}</dt><dd className="font-bold [overflow-wrap:anywhere]">{v}</dd></div>
            ))}
          </dl>
        </section>
      ) : scanning ? (
        <section className="rounded-[28px] bg-brand-950 p-4 text-white sm:p-8">
          <div className="relative mx-auto max-w-xl">
            <div id="qr-reader" className="w-full overflow-hidden rounded-[20px] bg-black [&_video]:rounded-[20px]" />
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="size-60 rounded-[28px] border-4 border-white shadow-[0_0_0_9999px_rgb(22_23_80/0.35)] [clip-path:inset(-9999px)]" />
            </div>
          </div>
          <p className="mt-5 text-center text-xl font-bold">Hold the code inside the square</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={stopScanning} className={btn({ tone: "white" })}><X /> Stop</button>
            <button type="button" onClick={() => { stopScanning(); setTyping(true); }} className={btn({ tone: "line" })}><Keyboard /> Type the ID</button>
          </div>
        </section>
      ) : (
        <section className="rounded-[28px] bg-brand-950 p-6 text-white sm:p-10">
          <p className="text-[clamp(2.75rem,8vw,6.5rem)] font-extrabold leading-[0.9] tracking-[-0.055em]">{loading ? "Checking…" : "Ready at the gate."}</p>
          <p className="mt-5 max-w-lg text-xl text-brand-200">Point your camera at the code on someone&apos;s ticket. You&apos;ll see their name before you let them in.</p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={startScanning} disabled={loading} className={cn(btn({ tone: "white", size: "lg" }), "min-h-16 px-10 text-xl")}><Camera /> Start scanning</button>
            <button type="button" onClick={() => setTyping(true)} disabled={loading} className={cn(btn({ tone: "line", size: "lg" }), "min-h-16 px-8 text-xl")}><Keyboard /> Type the ID</button>
          </div>
        </section>
      )}

      <Dialog open={typing} onOpenChange={setTyping}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Type the ticket ID</DialogTitle>
            <DialogDescription>It is printed on the ticket, under the code.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (manualId.trim()) find(manualId.trim()); }}>
            <Input id="ticketId" aria-label="Ticket ID" autoComplete="off" autoCapitalize="none" spellCheck={false} value={manualId} onChange={(e) => setManualId(e.target.value)} className="font-mono" />
            <button type="submit" disabled={loading || !manualId.trim()} className={cn(btn({ size: "lg" }), "w-full")}><Busy on={loading} label="Looking it up">Find ticket</Busy></button>
          </form>
        </DialogContent>
      </Dialog>
    </DashboardPage>
  );
}
