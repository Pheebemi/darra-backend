"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, QrCode, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { DashboardPage, Filters, Loading, Rows, Status } from "@/components/dashboard/dashboard-layout";
import { Empty, btn } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth/auth-context";
import { cn } from "@/lib/utils";

interface Attendee {
  ticket_id: string;
  name: string;
  email: string;
  tier: string;
  source: "online" | "offline";
  attended: boolean;
  scanned_at: string | null;
}
interface EventInfo {
  id: number;
  title: string;
  event_date: string | null;
  tickets: number;
}
interface Summary {
  total: number;
  attended: number;
  not_yet: number;
  online: number;
  offline: number;
  by_tier: { name: string; total: number; attended: number }[];
}
interface Payload {
  events: EventInfo[];
  event: EventInfo | null;
  summary: Summary | null;
  attendees: Attendee[];
}

type Filter = "all" | "attended" | "not_yet";
const REFRESH_MS = 30_000;

const fmtTime = (s: string) =>
  new Date(s).toLocaleString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const fmtClock = (d: Date) => d.toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

// A spreadsheet treats a cell that starts with = + - @ as a formula; neutralise names/emails that do.
const csvCell = (v: string) => {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
};

export default function SellerAttendancePage() {
  const { isAuthenticated } = useAuth();
  const [data, setData] = useState<Payload | null>(null);
  const [eventId, setEventId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");

  const load = useCallback(
    async (quiet = false) => {
      if (quiet) setRefreshing(true);
      try {
        const res = await fetch(`/api/seller/attendance${eventId ? `?event=${encodeURIComponent(eventId)}` : ""}`, { cache: "no-store" });
        if (!res.ok) throw new Error();
        setData((await res.json()) as Payload);
        setUpdatedAt(new Date());
      } catch {
        if (!quiet) toast.error("Couldn't load attendance");
        else toast.error("Couldn't refresh. Showing the last list.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [eventId],
  );

  useEffect(() => {
    if (isAuthenticated) load();
  }, [isAuthenticated, load]);

  // At the gate the list changes as people are scanned in: refresh by itself while the tab is open.
  useEffect(() => {
    if (!isAuthenticated) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") load(true);
    }, REFRESH_MS);
    return () => clearInterval(id);
  }, [isAuthenticated, load]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.attendees ?? []).filter((a) => {
      if (filter === "attended" && !a.attended) return false;
      if (filter === "not_yet" && a.attended) return false;
      return !q || `${a.name} ${a.email} ${a.tier}`.toLowerCase().includes(q);
    });
  }, [data, filter, query]);

  const downloadCsv = () => {
    if (!data?.attendees.length) return;
    const head = ["Name", "Email", "Ticket", "Bought", "Status", "Scanned at"];
    const lines = [head.map(csvCell).join(",")];
    for (const a of data.attendees) {
      lines.push(
        [a.name, a.email, a.tier, a.source === "online" ? "Online" : "Offline", a.attended ? "ATTENDED" : "not yet", a.scanned_at ? fmtTime(a.scanned_at) : ""]
          .map(csvCell)
          .join(","),
      );
    }
    const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-${(data.event?.title || "event").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const s = data?.summary;
  const pct = s && s.total ? Math.round((s.attended / s.total) * 100) : 0;

  return (
    <DashboardPage
      role="seller" title="Attendance" lead={data?.event?.title}
      actions={
        <>
          <Link href="/dashboard/seller/verify-tickets" className={btn()}><QrCode /> Scan tickets</Link>
          <button type="button" onClick={downloadCsv} disabled={!data?.attendees.length} className={btn({ tone: "soft" })}><Download /> Download list</button>
          <button type="button" onClick={() => load(true)} disabled={refreshing || loading} aria-label="Refresh" className={btn({ tone: "soft", size: "icon" })}><RefreshCw className={cn(refreshing && "animate-spin")} /></button>
        </>
      }
    >
      {data && data.events.length > 1 && (
        <div className="mb-8 max-w-lg">
          <label htmlFor="event" className="mb-2 block font-bold text-ink">Event</label>
          <select
            id="event" value={data.event ? String(data.event.id) : ""}
            onChange={(e) => { setLoading(true); setFilter("all"); setEventId(e.target.value); }}
            className="h-13 w-full rounded-2xl border-2 border-line-strong bg-surface px-4 text-base text-ink outline-none focus:border-brand-500"
          >
            {data.events.map((e) => <option key={e.id} value={e.id}>{e.title} ({e.tickets})</option>)}
          </select>
        </div>
      )}

      {loading ? <Loading rows={5} /> : !data?.event || !s ? (
        <Empty title="No tickets yet.">When people buy tickets to one of your events, they show up here so you can check them in.</Empty>
      ) : (
        <>
          <section className="rounded-[28px] bg-brand-950 p-6 text-white sm:p-10">
            <p className="text-lg text-brand-200">Inside now</p>
            <p className="mt-1 text-[clamp(3.5rem,11vw,9.5rem)] font-extrabold leading-[0.88] tracking-[-0.06em] tabular-nums">
              {s.attended}<span className="text-brand-300"> of {s.total}</span>
            </p>
            <div className="mt-7 h-4 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Share of tickets scanned in">
              <div className="h-full rounded-full bg-white transition-[width] duration-500" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-4 flex flex-wrap justify-between gap-x-6 gap-y-1 text-brand-200">
              <p>{pct}% in, {s.not_yet} still to come. {s.offline} bought offline, {s.online} online.</p>
              {updatedAt && <p>Updated {fmtClock(updatedAt)}, and every 30 seconds</p>}
            </div>
            {s.by_tier.length > 1 && (
              <ul className="mt-6 flex flex-wrap gap-2">
                {s.by_tier.map((t) => <li key={t.name} className="rounded-full bg-white/12 px-4 py-2 font-bold">{t.name}: {t.attended} of {t.total}</li>)}
              </ul>
            )}
          </section>

          <div className="mb-6 mt-9 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <Filters label="Show" value={filter} onChange={setFilter} options={[
              { id: "all", label: `Everyone (${s.total})` },
              { id: "attended", label: `Inside (${s.attended})` },
              { id: "not_yet", label: `Not yet (${s.not_yet})` },
            ]} />
            <div className="relative lg:w-80">
              <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-body" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or email" aria-label="Search attendees" className="rounded-full pl-12" />
            </div>
          </div>

          {rows.length === 0 ? (
            <p className="py-6 text-lg text-body">{query ? `No one matches “${query}”.` : filter === "attended" ? "No one has been scanned in yet." : "Everyone is in."}</p>
          ) : (
            <Rows>
              {rows.map((a) => (
                <li key={a.ticket_id} className="flex items-center justify-between gap-5 py-4">
                  <div className="min-w-0">
                    <p className="text-xl font-bold leading-tight tracking-tight text-ink [overflow-wrap:anywhere]">{a.name || "(no name)"}</p>
                    <p className="mt-0.5 truncate text-body">{a.email}</p>
                    <p className="truncate text-body">{a.tier}, bought {a.source}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <Status tone={a.attended ? "good" : "plain"}>{a.attended ? "Inside" : "Not yet"}</Status>
                    {a.attended && a.scanned_at && <p className="mt-1.5 text-body">{fmtTime(a.scanned_at)}</p>}
                  </div>
                </li>
              ))}
            </Rows>
          )}
        </>
      )}
    </DashboardPage>
  );
}
