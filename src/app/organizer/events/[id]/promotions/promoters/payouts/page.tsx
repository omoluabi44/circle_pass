"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { toast } from "react-hot-toast";
import { useSession } from "@/context/AuthContext";
import { formatNaira, getPromoterOverview } from "@/lib/api/promoters";

export default function PromoterPayoutsPage() {
  const params = useParams();
  const id = params?.id as string;
  const { data: session, status } = useSession();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const token = session?.accessToken as string;
  const load = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true);
    try {
      setData(await getPromoterOverview(token, id));
    } catch (err: any) {
      toast.error(err.message || "Could not load promoter payouts");
    } finally {
      setLoading(false);
    }
  }, [id, token]);

  useEffect(() => {
    if (status !== "loading") load();
  }, [load, status]);

  if (loading && !data) {
    return <p className="text-sm text-muted-foreground">Loading promoter payouts...</p>;
  }
  if (!data) return null;

  const payouts = data.payouts || [];

  return (
    <div className="space-y-6">
      <section className="bg-card border border-border rounded-2xl p-5">
        <h2 className="text-lg font-bold">Commission liability</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Promoter commissions are reserved from event proceeds as sales are confirmed.
          CirclePass centrally processes verified promoter payouts.
        </p>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mt-4">
          {[
            ["Pending", data.totals?.pending_kobo],
            ["Available", data.totals?.available_kobo],
            ["Processing", data.totals?.processing_kobo],
            ["Paid", data.totals?.paid_kobo],
            ["Reversed", data.totals?.reversed_kobo],
          ].map(([label, value]) => (
            <div key={String(label)} className="bg-secondary/40 border border-border rounded-xl p-4">
              <p className="text-xs text-muted-foreground font-medium">{label}</p>
              <p className="text-lg font-bold mt-1">{formatNaira(Number(value || 0))}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-card border border-border rounded-2xl p-5">
        <h2 className="text-lg font-bold mb-4">Payouts & transactions</h2>
        {payouts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No promoter payouts have been requested for this event yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-2 pr-4">Promoter</th>
                  <th className="py-2 pr-4">Amount</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Reference</th>
                  <th className="py-2 pr-4">Bank</th>
                  <th className="py-2 pr-4">Requested</th>
                  <th className="py-2">Processed</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((p: any) => (
                  <tr key={p.id} className="border-b border-border/60 last:border-0 align-top">
                    <td className="py-3 pr-4">{p.promoter_email}</td>
                    <td className="py-3 pr-4 font-semibold">{formatNaira(p.amount_kobo)}</td>
                    <td className="py-3 pr-4">
                      {p.status}
                      {p.failure_reason && (
                        <div className="text-xs text-red-600">{p.failure_reason}</div>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs">{p.reference}</td>
                    <td className="py-3 pr-4 text-xs">
                      {p.bank_name} · {String(p.account_number || "").slice(-4)}
                    </td>
                    <td className="py-3 pr-4 text-xs text-muted-foreground">
                      {p.requested_at ? new Date(p.requested_at).toLocaleString("en-NG") : "-"}
                    </td>
                    <td className="py-3 text-xs text-muted-foreground">
                      {p.processed_at ? new Date(p.processed_at).toLocaleString("en-NG") : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
