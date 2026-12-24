export interface Earnings {
  total_sales: number;
  total_commission: number;
  total_payouts: number;
  available_balance: number;
  last_updated: string;
}

/** The signed-in seller's totals. Django sends decimals as strings. */
export async function readEarnings(): Promise<Earnings> {
  const res = await fetch("/api/seller/earnings");
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || typeof data !== "object") {
    throw new Error(data?.message || data?.error || "Couldn't load your earnings");
  }
  const n = (v: unknown) => Number(v) || 0;
  return {
    total_sales: n(data.total_sales),
    total_commission: n(data.total_commission),
    total_payouts: n(data.total_payouts),
    available_balance: n(data.available_balance),
    last_updated: data.last_updated || new Date().toISOString(),
  };
}
