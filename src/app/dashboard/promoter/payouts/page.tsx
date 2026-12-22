"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import { useSession } from "@/context/AuthContext";
import {
  formatNaira,
  getPromoterHubPayouts,
  requestPromoterPayout,
  resolvePromoterBank,
  savePromoterHubBank,
} from "@/lib/api/promoters";
import { API_URL } from "@/lib/api/config";

export default function PromoterHubPayoutsPage() {
  const { data: session, status } = useSession();
  const token = session?.accessToken as string;
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [banks, setBanks] = useState<any[]>([]);
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("");
  const [autoEnabled, setAutoEnabled] = useState(false);
  const [frequency, setFrequency] = useState("WEEKLY");
  const [minPayout, setMinPayout] = useState("5000");

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const res = await getPromoterHubPayouts(token);
      setData(res);
      setAutoEnabled(!!res.bank?.auto_payout_enabled);
      setFrequency(res.bank?.payout_frequency || "WEEKLY");
      setMinPayout(String(Math.round((res.bank?.min_payout_kobo ?? 500000) / 100)));
      if (res.bank?.bank_code) setBankCode(res.bank.bank_code);
      if (res.bank?.account_number) setAccountNumber(res.bank.account_number);
    } catch (err: any) {
      setError(err.message || "Could not load payouts");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (status !== "loading") load();
  }, [load, status]);

  useEffect(() => {
    if (!token) return;
    fetch(`${API_URL}/organizer/banks/`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((payload) => {
        const list = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
        setBanks(list);
      })
      .catch(() => {});
  }, [token]);

  const verifyBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const bank = banks.find((b) => String(b.code) === String(bankCode));
    const bankName = bank?.name || data?.bank?.bank_name || "";
    if (!bankName || !bankCode || !accountNumber) {
      toast.error("Select your bank and enter your account number");
      return;
    }
    setBusy(true);
    try {
      await resolvePromoterBank(token, {
        bank_name: bankName,
        bank_code: bankCode,
        account_number: accountNumber,
      });
      toast.success("Bank account verified");
      await load();
    } catch (err: any) {
      toast.error(err.message || "Bank verification failed");
    } finally {
      setBusy(false);
    }
  };

  const saveAuto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    try {
      await savePromoterHubBank(token, {
        auto_payout_enabled: autoEnabled,
        payout_frequency: frequency,
        min_payout_kobo: Math.round(Number(minPayout || 0) * 100),
      });
      toast.success("Payout preferences saved");
      await load();
    } catch (err: any) {
      toast.error(err.message || "Could not save preferences");
    } finally {
      setBusy(false);
    }
  };

  const requestPayout = async () => {
    if (!token) return;
    setBusy(true);
    try {
      const payload = amount.trim() ? { amount_kobo: Math.round(Number(amount) * 100) } : {};
      await requestPromoterPayout(token, payload);
      toast.success("Withdrawal requested");
      setAmount("");
      await load();
    } catch (err: any) {
      toast.error(err.message || "Could not request withdrawal");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <p className="text-sm text-muted-foreground">Loading payouts...</p>;
  if (error || !data) {
    return <p className="text-sm text-muted-foreground">{error || "Could not load payouts"}</p>;
  }

  const bank = data.bank || {};
  const payouts = data.payouts || [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          ["Available", data.available_kobo],
          ["Pending", data.pending_kobo],
          ["Processing", data.processing_kobo],
          ["Paid", data.paid_kobo],
        ].map(([label, value]) => (
          <div key={String(label)} className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-lg font-bold mt-1">{formatNaira(Number(value || 0))}</p>
          </div>
        ))}
      </div>

      <section className="bg-card border border-border rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="text-lg font-bold">Bank account</h2>
          <p className="text-sm text-muted-foreground">
            {bank.bank_verified
              ? `Verified: ${bank.bank_name} · ${bank.account_name} · ${String(bank.account_number || "").replace(/.(?=.{4})/g, "*")}`
              : "Add and verify your Nigerian bank account before requesting a payout."}
          </p>
        </div>
        <form onSubmit={verifyBank} className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <select
            value={bankCode}
            onChange={(e) => setBankCode(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-border bg-background text-sm"
            required
          >
            <option value="">Select bank</option>
            {banks.map((b: any) => (
              <option key={b.code} value={b.code}>{b.name}</option>
            ))}
            {banks.length === 0 && bank.bank_name && (
              <option value={bank.bank_code}>{bank.bank_name}</option>
            )}
          </select>
          <input
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            placeholder="10-digit account number"
            inputMode="numeric"
            required
            className="px-3 py-2.5 rounded-xl border border-border bg-background text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-60"
          >
            Verify bank account
          </button>
        </form>
      </section>

      <section className="bg-card border border-border rounded-2xl p-5 space-y-4">
        <h2 className="text-lg font-bold">Withdraw available balance</h2>
        {data.recovery_owed_kobo > 0 && (
          <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
            Recovery owed from reversed paid commissions: {formatNaira(data.recovery_owed_kobo)}. Future commissions will offset this amount.
          </p>
        )}
        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1">Amount (₦, leave blank for all)</label>
            <input
              type="number"
              min="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={String(Math.round((data.available_kobo || 0) / 100))}
              className="px-3 py-2.5 rounded-xl border border-border bg-background text-sm"
            />
          </div>
          <button
            onClick={requestPayout}
            disabled={busy || !bank.bank_verified || bank.payouts_suspended || (data.available_kobo || 0) <= 0}
            className="px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-60"
          >
            Request withdrawal
          </button>
        </div>
        {bank.payouts_suspended && (
          <p className="text-sm text-red-600">Your payouts are on hold. Contact support for assistance.</p>
        )}
      </section>

      <section className="bg-card border border-border rounded-2xl p-5 space-y-4">
        <h2 className="text-lg font-bold">Automated payouts</h2>
        <form onSubmit={saveAuto} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={autoEnabled} onChange={(e) => setAutoEnabled(e.target.checked)} />
            Enable automatic payouts
          </label>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1">Frequency</label>
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm"
            >
              <option value="DAILY">Daily</option>
              <option value="WEEKLY">Weekly</option>
              <option value="BIWEEKLY">Every 2 weeks</option>
              <option value="MONTHLY">Monthly</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1">Minimum balance (₦)</label>
            <input
              type="number"
              min="0"
              value={minPayout}
              onChange={(e) => setMinPayout(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2.5 rounded-xl border border-border text-sm font-semibold hover:bg-secondary disabled:opacity-60"
          >
            Save preferences
          </button>
        </form>
      </section>

      <section className="bg-card border border-border rounded-2xl p-5">
        <h2 className="text-lg font-bold mb-4">Payout history</h2>
        {payouts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No payout requests yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-2 pr-4">Reference</th>
                  <th className="py-2 pr-4">Amount</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Bank</th>
                  <th className="py-2 pr-4">Requested</th>
                  <th className="py-2">Processed</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((p: any) => (
                  <tr key={p.id} className="border-b border-border/60 last:border-0 align-top">
                    <td className="py-3 pr-4 font-mono text-xs">{p.reference}</td>
                    <td className="py-3 pr-4 font-semibold">{formatNaira(p.amount_kobo)}</td>
                    <td className="py-3 pr-4">
                      {p.status}
                      {p.failure_reason && <div className="text-xs text-red-600">{p.failure_reason}</div>}
                    </td>
                    <td className="py-3 pr-4 text-xs">{p.bank_name} · {String(p.account_number || "").slice(-4)}</td>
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
