"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Banknote, Info, Loader2, X } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { getAdminRevenue, type AdminRevenue } from "@/lib/api/admin";

const PERIODS = [
  { value: "all", label: "All time" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
  { value: "custom", label: "Custom range" },
] as const;

const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString()}`;

export default function PlatformRevenueCard({ initialTotal }: { initialTotal: number }) {
  const { data: session } = useSession();
  const [period, setPeriod] = useState("all");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [revenue, setRevenue] = useState<AdminRevenue | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);

  const load = useCallback(
    async (nextPeriod: string, range?: { start?: string; end?: string }) => {
      const token = (session as any)?.accessToken;
      if (!token) return;
      setLoading(true);
      setError("");
      try {
        const data = await getAdminRevenue(token, nextPeriod, range);
        setRevenue(data);
      } catch (err: any) {
        setError(err?.message || "Could not load revenue.");
      } finally {
        setLoading(false);
      }
    },
    [session],
  );

  useEffect(() => {
    if (session) load("all");
  }, [session, load]);

  const choosePeriod = (value: string) => {
    setPeriod(value);
    if (value === "custom") {
      // Wait for the dates and the Apply button.
      return;
    }
    load(value);
  };

  const applyCustom = () => {
    if (!customStart || !customEnd) {
      setError("Choose both a start and an end date.");
      return;
    }
    load("custom", { start: customStart, end: customEnd });
  };

  const total = revenue?.total_fees ?? initialTotal;
  const periodLabel = revenue?.label ?? "All time";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="bg-card border border-border rounded-2xl p-5 hover:border-primary/50 transition-all hover:-translate-y-1 hover:shadow-md group text-left w-full"
      >
        <div className="flex justify-between items-start mb-4">
          <div className="w-10 h-10 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
            <Banknote className="w-5 h-5" />
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <span className="text-xs font-medium">{periodLabel}</span>
            <Info className="w-4 h-4 text-primary" />
          </div>
        </div>
        <p className="text-3xl font-extrabold text-foreground mb-1">
          {loading && !revenue ? <Loader2 className="w-6 h-6 animate-spin" /> : naira(total)}
        </p>
        <p className="text-sm font-medium text-muted-foreground">Platform Revenue (Fees)</p>
        <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1 group-hover:text-primary transition-colors">
          Tap to see the Paystack / CirclePass split
          <ArrowRight className="w-3.5 h-3.5" />
        </p>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <div className="relative bg-background border border-border rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 p-5 border-b border-border">
              <div>
                <h2 className="text-xl font-bold text-foreground">Platform Revenue</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  Every paid ticket carries a 5% platform fee: Paystack keeps the payment processing share
                  processing and CirclePass earns the remaining 3.6%. Free tickets carry no fee.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-2 rounded-lg hover:bg-secondary text-muted-foreground"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Period filters */}
              <div className="flex flex-wrap gap-2">
                {PERIODS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => choosePeriod(option.value)}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                      period === option.value
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              {period === "custom" && (
                <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
                  <label className="text-sm font-medium text-foreground flex-1">
                    From
                    <input
                      type="date"
                      value={customStart}
                      max={customEnd || undefined}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="mt-1 w-full px-3 py-2 bg-background border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                    />
                  </label>
                  <label className="text-sm font-medium text-foreground flex-1">
                    To
                    <input
                      type="date"
                      value={customEnd}
                      min={customStart || undefined}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="mt-1 w-full px-3 py-2 bg-background border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={applyCustom}
                    className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-semibold hover:bg-primary/90 transition-colors"
                  >
                    Apply
                  </button>
                </div>
              )}

              {error && <p className="text-sm text-destructive">{error}</p>}

              {/* Totals */}
              <div className="rounded-xl bg-primary/5 border border-primary/20 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-muted-foreground">
                    Total platform fees · {periodLabel}
                  </p>
                  {loading && <Loader2 className="w-4 h-4 animate-spin text-primary" />}
                </div>
                <p className="text-3xl font-extrabold text-foreground mt-1">{naira(total)}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  From {revenue?.paid_orders ?? 0} paid order{(revenue?.paid_orders ?? 0) === 1 ? "" : "s"} ·
                  {" "}gross ticket sales {naira(revenue?.gross_sales ?? 0)}
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-border p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Payment processing · {revenue?.nomba_percent ?? 1.4}%
                  </p>
                  <p className="text-2xl font-bold text-foreground mt-1">
                    {naira(revenue?.nomba_fees ?? 0)}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Collected to process card, transfer and USSD payments.
                  </p>
                </div>
                <div className="rounded-xl border border-border p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    CirclePass · {revenue?.circlepass_percent ?? 3.6}%
                  </p>
                  <p className="text-2xl font-bold text-foreground mt-1">
                    {naira(revenue?.circlepass_fees ?? 0)}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    CirclePass&apos;s share of the 5% ticketing fee.
                  </p>
                </div>
              </div>

              <p className="text-xs text-muted-foreground">
                Figures come from completed paid orders and include fees the organizer chose to
                absorb. Periods follow Nigerian time.
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
