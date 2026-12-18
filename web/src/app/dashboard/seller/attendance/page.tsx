"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { DashboardLayout } from "@/components/dashboard/dashboard-layout";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CheckCircle2, Circle, Download, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";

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
  const { user, isAuthenticated, initialized } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<Payload | null>(null);
  const [eventId, setEventId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (initialized && !isAuthenticated) router.push("/login");
  }, [isAuthenticated, initialized, router]);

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

  if (!initialized || !isAuthenticated) {
    return (
      <DashboardLayout>
        <div className="flex h-full items-center justify-center">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
        </div>
      </DashboardLayout>
    );
  }
  if ((user?.user_type || "buyer").toLowerCase() !== "seller") {
    router.push("/dashboard/buyer");
    return null;
  }

  const s = data?.summary;
  const pct = s && s.total ? Math.round((s.attended / s.total) * 100) : 0;

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-4xl space-y-6 p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-accent-link">Events</p>
            <h1 className="text-2xl font-semibold text-ink sm:text-3xl">Attendance</h1>
            {data?.event && <p className="mt-1 text-sm text-body">{data.event.title}</p>}
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => load(true)} disabled={refreshing || loading}>
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} /> Refresh
            </Button>
            <Button size="sm" onClick={downloadCsv} disabled={!data?.attendees.length}>
              <Download className="mr-1.5 h-3.5 w-3.5" /> Download CSV
            </Button>
          </div>
        </div>

        {data && data.events.length > 1 && (
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-body">Event</span>
            <select
              value={data.event ? String(data.event.id) : ""}
              onChange={(e) => {
                setLoading(true);
                setFilter("all");
                setEventId(e.target.value);
              }}
              className="w-full rounded-xl border border-line-strong bg-surface px-4 py-2.5 text-sm text-ink outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 sm:w-auto"
            >
              {data.events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title} ({e.tickets})
                </option>
              ))}
            </select>
          </label>
        )}

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-28 w-full rounded-3xl" />
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-16 w-full rounded-3xl" />
            ))}
          </div>
        ) : !data?.event || !s ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-brand-200 bg-surface py-16 text-center">
            <img src="/illustrations/no-data.svg" alt="" className="mb-6 h-28 w-auto" />
            <p className="font-medium text-ink">No tickets yet</p>
            <p className="mt-1 max-w-xs text-xs text-body">When people buy tickets to one of your events, they show up here so you can check them in.</p>
          </div>
        ) : (
          <>
            {/* Totals */}
            <div className="rounded-3xl border border-line bg-surface p-5">
              <div className="grid grid-cols-3 gap-4 text-center">
                <div>
                  <p className="text-3xl font-semibold text-ink tabular-nums">{s.total}</p>
                  <p className="text-xs text-body">Tickets</p>
                </div>
                <div>
                  <p className="text-3xl font-semibold text-ok tabular-nums">{s.attended}</p>
                  <p className="text-xs text-body">Attended</p>
                </div>
                <div>
                  <p className="text-3xl font-semibold text-strong tabular-nums">{s.not_yet}</p>
                  <p className="text-xs text-body">Not yet</p>
                </div>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-inset" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Share of tickets scanned in">
                <div className="h-full rounded-full bg-ok transition-all" style={{ width: `${pct}%` }} />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-body">
                <span>
                  {pct}% checked in · {s.offline} offline · {s.online} online
                </span>
                {updatedAt && <span className="text-subtle">Updated {fmtClock(updatedAt)} · refreshes every 30s</span>}
              </div>
              {s.by_tier.length > 1 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {s.by_tier.map((t) => (
                    <span key={t.name} className="rounded-full bg-inset px-3 py-1 text-xs text-body">
                      {t.name}: {t.attended}/{t.total}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Search and filters */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex w-fit gap-1 rounded-full border border-line-strong bg-surface p-1">
                {(
                  [
                    { key: "all", label: `All (${s.total})` },
                    { key: "attended", label: `Attended (${s.attended})` },
                    { key: "not_yet", label: `Not yet (${s.not_yet})` },
                  ] as const
                ).map(({ key, label }) => (
                  <button
                    key={key}
                    onClick={() => setFilter(key)}
                    aria-pressed={filter === key}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${filter === key ? "bg-brand-500 text-white" : "text-body hover:text-accent-link"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="relative sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search name or email"
                  aria-label="Search attendees"
                  className="w-full rounded-full border border-line-strong bg-surface py-2 pl-9 pr-4 text-sm text-ink outline-none placeholder:text-faint focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
                />
              </div>
            </div>

            {/* List */}
            {rows.length === 0 ? (
              <p className="rounded-3xl border border-dashed border-line-strong bg-surface py-10 text-center text-sm text-body">
                {query ? `No one matches “${query}”.` : filter === "attended" ? "No one has been scanned in yet." : "Everyone has been scanned in."}
              </p>
            ) : (
              <ul className="space-y-2">
                {rows.map((a) => (
                  <li key={a.ticket_id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${a.attended ? "bg-ok-soft text-ok" : "bg-inset text-faint"}`}>
                      {a.attended ? <CheckCircle2 className="h-4 w-4" aria-label="Attended" /> : <Circle className="h-4 w-4" aria-label="Not yet" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-strong">{a.name || "(no name)"}</p>
                      <p className="truncate text-xs text-body">{a.email}</p>
                      <p className="truncate text-[11px] text-subtle sm:hidden">
                        {a.tier} · {a.source === "online" ? "Online" : "Offline"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={`text-xs font-medium ${a.attended ? "text-ok" : "text-subtle"}`}>
                        {a.attended ? (a.scanned_at ? `In · ${fmtTime(a.scanned_at)}` : "In") : "Not yet"}
                      </p>
                      <p className="hidden text-[11px] text-subtle sm:block">
                        {a.tier} · {a.source === "online" ? "Online" : "Offline"}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
