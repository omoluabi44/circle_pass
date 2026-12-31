"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";

function naira(kobo: number) {
  return `₦${(Number(kobo || 0) / 100).toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;
}

export default function OrderReceiptPage() {
  const params = useParams();
  const { data: session, status } = useSession();
  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (status === "loading") return;
    if (status === "unauthenticated") { window.location.href = `/login?callbackUrl=/dashboard/orders/${params.id}`; return; }
    const token = (session as any)?.accessToken;
    if (!token) { setLoading(false); return; }
    (async () => {
      try {
        const res = await fetch(`${API_URL}/orders/${params.id}/receipt/`, { headers: { Authorization: `Bearer ${token}` } });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.detail || "Could not load this order.");
        setOrder(data);
      } catch (err: any) {
        setError(err?.message || "Could not load this order.");
      } finally {
        setLoading(false);
      }
    })();
  }, [params.id, session, status]);

  const saveReceipt = () => {
    if (!order) return;
    const lines = [
      `CirclePass receipt ${order.reference}`,
      `${order.event.title}`,
      `${order.event.date} ${order.event.time} · ${order.event.venue}`,
      "",
      ...order.items.map((item: any) => `${item.quantity} × ${item.name} — ${naira(item.line_total)}`),
      "",
      `Subtotal: ${naira(order.subtotal)}`,
      ...(order.discount_amount > 0 ? [`Discount: -${naira(order.discount_amount)}`] : []),
      `Service fee: ${naira(order.fee_amount)}`,
      `Total paid: ${naira(order.total_amount)}`,
      order.payment?.provider ? `Paid with: ${order.payment.provider} ${order.payment.last4 ? `ending ${order.payment.last4}` : order.payment.channel || ""}` : "Free ticket",
      `Reference: ${order.reference}`,
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `circlepass-receipt-${String(order.reference || order.id).replace(/[^a-z0-9-]/gi, "-")}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (loading) return <p className="mu c" style={{ padding: 60 }}>Loading receipt…</p>;

  if (error || !order) {
    return (
      <div className="bx tin c" style={{ padding: 44 }}>
        <h3>{error || "Receipt not found"}</h3>
        <Link className="bt mt16" href="/dashboard/tickets">Back to tickets</Link>
      </div>
    );
  }

  const firstTicket = order.tickets?.[0];
  const payLabel = order.total_amount === 0 && !order.payment?.last4
    ? "Free ticket"
    : order.payment?.provider
      ? `${order.payment.provider}${order.payment.last4 ? ` · Card ending ${order.payment.last4}` : order.payment.channel ? ` · ${order.payment.channel.replace(/_/g, " ")}` : ""}`
      : order.payment?.last4 ? `Card ending ${order.payment.last4}` : "Paid";

  return (
    <main tabIndex={-1} className="pgin">
      <div className="w" style={{ paddingBlock: "24px 100px", maxWidth: 620, marginInline: "auto" }}>
        <Link className="back" href="/dashboard/tickets">
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
          My tickets
        </Link>
        <h1 className="mt16 or27h">Order {order.reference}</h1>
        <p className="mu mt4">
          {order.created_at
            ? new Date(order.created_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })
            : order.date_label}
        </p>

        <div className="bx mt24 col g12">
          <div className="row">
            <div className="fl" style={{ width: 56, borderRadius: 12, flex: "none" }}>
              {order.event?.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={order.event.image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                <span style={{ display: "grid", placeItems: "center", width: "100%", height: "100%", background: "var(--in)", color: "#fff", fontWeight: 650 }}>CP</span>
              )}
            </div>
            <span className="gr">
              <h3>{order.event.title}</h3>
              <p className="mu sm">{order.event.date}, {order.event.time}. {order.event.venue}</p>
            </span>
          </div>
          <div className="ln27" style={{ height: 1, background: "var(--ln)" }} />
          {order.items.map((item: any) => (
            <div key={`${item.name}-${item.quantity}`} className="row sb">
              <span className="mu">{item.name} × {item.quantity}</span>
              <b className="b">{naira(item.line_total)}</b>
            </div>
          ))}
          {order.discount_amount > 0 && (
            <div className="row sb">
              <span className="mu">Discount</span>
              <b className="b">−{naira(order.discount_amount)}</b>
            </div>
          )}
          <div className="row sb">
            <span className="mu">Service fee</span>
            <b className="b">{order.fee_amount > 0 ? naira(order.fee_amount) : "₦0"}</b>
          </div>
          <div className="row sb" style={{ borderTop: "1px solid var(--ln)", paddingTop: 12 }}>
            <span className="b">You paid</span>
            <b className="b num" style={{ fontSize: 20 }}>{naira(order.total_amount)}</b>
          </div>
          <div className="row sb">
            <span className="mu">Paid with</span>
            <b className="b">{payLabel}</b>
          </div>
        </div>

        <div className="row wrap g8 mt24">
          <Link className="bt" href={firstTicket?.qr_token ? `/t/${firstTicket.qr_token}` : "/dashboard/tickets"}>Open my ticket</Link>
          <button type="button" className="bt w2" onClick={saveReceipt}>
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M8 11.500l4 4 4-11.500" style={{ display: "none" }} /><path d="M12 4v11M8 11.500l4 4 4-4M5 20h14" /></svg>
            Save receipt
          </button>
          <Link className="bt w2" href="/help">Get help</Link>
        </div>
      </div>
    </main>
  );
}
