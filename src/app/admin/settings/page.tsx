"use client";

import { useEffect, useState } from "react";
import { formatLagosDateTime } from "@/lib/time";
import { useSession } from "@/context/AuthContext";
import {
  CreditCard, CheckCircle2, AlertCircle, RefreshCw, ShieldCheck, Loader2,
} from "lucide-react";
import {
  getPaymentGatewaySetting,
  type PaymentGatewayOption,
} from "@/lib/api/admin";
import { PlatformSettingsManager } from "@/components/admin/PlatformSettingsManager";

export default function SettingsPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [option, setOption] = useState<PaymentGatewayOption | null>(null);
  const [updatedAt, setUpdatedAt] = useState("");

  const load = async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const data = await getPaymentGatewaySetting(token);
      const paystack = (data.gateways || []).find((g) => g.id === "PAYSTACK");
      setOption(paystack || {
        id: "PAYSTACK",
        name: "Paystack",
        configured: data.gateway === "PAYSTACK",
        active: data.gateway === "PAYSTACK",
      });
      setUpdatedAt(data.updated_at || "");
    } catch (err: any) {
      setError(err.message || "Could not load payment settings.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [token]);

  if (loading) {
    return (
      <div className="adm-state">
        <Loader2 className="i spin" aria-hidden="true" />
        <p>Loading settings…</p>
      </div>
    );
  }

  return (
    <div>
      <header>
        <h1>Settings</h1>
        <p className="mu mt4">Platform-wide controls for CirclePass. Only Super admins can change these.</p>
      </header>

      <section className="bx mt24">
        <div className="row top g16">
          <span className="cp-search-icon" style={{ width: 48, height: 48 }}>
            <CreditCard className="h-[22px] w-[22px]" />
          </span>
          <div className="gr">
            <h2>Payment gateway</h2>
            <p className="mu sm mt4">
              Paystack processes all paid tickets. Cards, bank transfer and USSD use the Paystack inline popup.
              Free (₦0) tickets never touch a gateway.
            </p>
          </div>
        </div>

        <div className="adm-gateway-card mt16">
          <div className="row sb wrap g12">
            <div className="row g12">
              <span className={option?.configured ? "tag ok" : "tag no"}>
                {option?.configured ? <CheckCircle2 className="i" style={{ width: 14, height: 14 }} /> : <AlertCircle className="i" style={{ width: 14, height: 14 }} />}
                {option?.configured ? "Paystack connected" : "Paystack not configured"}
              </span>
              {option?.active && <span className="tag g">Active gateway</span>}
            </div>
            <button type="button" className="bt w2 s" onClick={load} disabled={loading}>
              <RefreshCw className="i" /> Refresh
            </button>
          </div>
          <p className="mu sm mt12">
            Existing Paystack payment links and webhooks keep working. Paid tickets are only issued after the backend verifies the payment.
          </p>
        </div>

        {error && (
          <div className="adm-alert no mt16" role="alert">
            <AlertCircle className="i" />
            <span>{error}</span>
            <button type="button" className="bt w2 s" onClick={load}>Try again</button>
          </div>
        )}

        <div className="adm-note mt16">
          <ShieldCheck className="i" style={{ width: 18, height: 18, color: "var(--in)" }} />
          <p className="mu sm">
            Free tickets are issued immediately at ₦0 with no card details. {updatedAt && <>Last updated {formatLagosDateTime(updatedAt)}.</>}
          </p>
        </div>
      </section>

      <PlatformSettingsManager />
    </div>
  );
}
