"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle, ArrowRight, ChevronRight, Loader2, RefreshCw,
} from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatLagosDateTime } from "@/lib/time";

type Overview = {
  total_users: number;
  active_events: number;
  live_events_count: number;
  upcoming_events_count: number;
  events_awaiting_review: number;
  pending_verifications_count: number;
  pending_ambassadors_count: number;
  reported_gallery_count: number;
  open_support_tickets_count: number;
  pending_payouts_count: number;
  failed_payouts_count: number;
  total_tickets_sold: number;
  total_ticket_scans: number;
  total_event_visits: number;
  windows?: Record<string, any>;
  recent_payouts?: any[];
  events_summary?: any[];
};

const EMPTY: Overview = {
  total_users: 0,
  active_events: 0,
  live_events_count: 0,
  upcoming_events_count: 0,
  events_awaiting_review: 0,
  pending_verifications_count: 0,
  pending_ambassadors_count: 0,
  reported_gallery_count: 0,
  open_support_tickets_count: 0,
  pending_payouts_count: 0,
  failed_payouts_count: 0,
  total_tickets_sold: 0,
  total_ticket_scans: 0,
  total_event_visits: 0,
  windows: {},
  recent_payouts: [],
  events_summary: [],
};

function naira(kobo: number) {
  return `₦${Math.round((Number(kobo) || 0) / 100).toLocaleString("en-NG")}`;
}

function tagClass(status: string) {
  const s = String(status || "").toUpperCase();
  if (["SUCCESSFUL", "COMPLETED", "SENT"].includes(s)) return "tag ok";
  if (["FAILED", "REVERSED", "CANCELLED", "REJECTED"].includes(s)) return "tag no";
  return "tag g";
}

function statusLabel(status: string) {
  const s = String(status || "").toUpperCase();
  if (s === "SUCCESSFUL" || s === "COMPLETED") return "Sent";
  if (s === "FAILED") return "Failed";
  if (s === "REVERSED") return "Reversed";
  if (s === "PROCESSING") return "Processing";
  if (s === "PENDING") return "Pending";
  return status || "—";
}

export default function AdminDashboardPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [data, setData] = useState<Overview>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/admin/overview/`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.detail || "Could not load the admin dashboard.");
      setData({ ...EMPTY, ...json });
    } catch (err: any) {
      setError(err?.message || "Could not load the admin dashboard.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  if (loading && !data.total_users && !data.active_events && !data.recent_payouts?.length) {
    return (
      <div className="adm-state">
        <Loader2 className="i spin" aria-hidden="true" />
        <p>Loading the admin dashboard…</p>
      </div>
    );
  }

  const today = data.windows?.today || {};
  const totalNeeds =
    Number(data.pending_verifications_count || 0) +
    Number(data.pending_ambassadors_count || 0) +
    Number(data.reported_gallery_count || 0);

  const actionRows: { href: string; title: string; sub: string }[] = [];
  if (totalNeeds > 0) {
    actionRows.push({
      href: "/admin/needs-a-look",
      title: `${totalNeeds} thing${totalNeeds === 1 ? "" : "s"} need a look`,
      sub: "Badge requests, ambassador applications and reported photos",
    });
  }
  if (Number(data.failed_payouts_count || 0) > 0) {
    actionRows.push({
      href: "/admin/payouts",
      title: `${data.failed_payouts_count} failed withdrawal${Number(data.failed_payouts_count) === 1 ? "" : "s"}`,
      sub: "The organiser is waiting — review the payout",
    });
  }
  if (Number(data.pending_payouts_count || 0) > 0) {
    actionRows.push({
      href: "/admin/payouts",
      title: `${data.pending_payouts_count} withdrawal${Number(data.pending_payouts_count) === 1 ? "" : "s"} in progress`,
      sub: "Track the Paystack transfer status",
    });
  }
  if (Number(data.open_support_tickets_count || 0) > 0) {
    actionRows.push({
      href: "/admin/support",
      title: `${data.open_support_tickets_count} open message${Number(data.open_support_tickets_count) === 1 ? "" : "s"}`,
      sub: "People waiting for help",
    });
  }
  if (Number(data.events_awaiting_review || 0) > 0) {
    actionRows.push({
      href: "/admin/events",
      title: `${data.events_awaiting_review} event${Number(data.events_awaiting_review) === 1 ? "" : "s"} awaiting review`,
      sub: "Check the event and decide",
    });
  }

  const checkInRate = Number(data.total_tickets_sold) > 0
    ? Math.round((Number(data.total_ticket_scans) / Number(data.total_tickets_sold)) * 100)
    : 0;

  const recentPayouts = data.recent_payouts || [];
  const topEvents = (data.events_summary || []).slice(0, 8);

  return (
    <div className="space-y-0">
      <div className="row sb wrap g8">
        <h1>Admin dashboard</h1>
        <button
          type="button"
          onClick={() => setReloadKey((key) => key + 1)}
          className="bt w2 s"
          disabled={loading}
        >
          {loading ? <Loader2 className="i spin" /> : <RefreshCw className="i" />}
          Refresh
        </button>
      </div>

      {error && (
        <div className="adm-alert no mt16" role="alert">
          <AlertCircle className="i" />
          <span>{error}</span>
          <button type="button" className="bt w2 s" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
        </div>
      )}

      <div className="bx mt24" style={{ borderRadius: 28 }}>
        <div className="nm">
          <div><b className="num">{Number(data.total_event_visits || 0).toLocaleString()}</b><span>event page visits</span></div>
          <div><b className="num">{Number(data.total_users || 0).toLocaleString()}</b><span>registered people</span></div>
          <div><b className="num">{Number(data.active_events || 0).toLocaleString()}</b><span>published events</span></div>
          <div><b className="num">{Number(data.live_events_count || 0).toLocaleString()}</b><span>live events</span></div>
          <div><b className="num">{Number(data.total_tickets_sold || 0).toLocaleString()}</b><span>tickets</span></div>
          <div><b className="num">{Number(data.total_ticket_scans || 0).toLocaleString()}</b><span>people checked in</span></div>
          <div><b className="num">{checkInRate}%</b><span>come in, on average</span></div>
        </div>
      </div>

      <div className="two mt32">
        <div>
          <h2>Action needed</h2>
          {actionRows.length === 0 ? (
            <div className="bx mt12 adm-empty">
              <b>Nothing needs a look right now.</b>
              <p className="mu sm mt4">New applications, reports and payout issues will show here as they arrive.</p>
            </div>
          ) : (
            <div className="ls mt8">
              {actionRows.map((row) => (
                <Link key={row.href + row.title} href={row.href}>
                  <span className="gr">
                    <h4>{row.title}</h4>
                    <p className="mu sm">{row.sub}</p>
                  </span>
                  <ChevronRight className="i" style={{ width: 20, height: 20, color: "var(--mu)" }} />
                </Link>
              ))}
            </div>
          )}
        </div>

        <div>
          <h2>Today</h2>
          <div className="bx mt12">
            <div className="ls" style={{ margin: "-10px 0" }}>
              <div><span className="gr mu">Tickets sold</span><b className="b num">{Number(today.tickets_sold || 0).toLocaleString()}</b></div>
              <div><span className="gr mu">New people</span><b className="b num">{Number(today.new_users || 0).toLocaleString()}</b></div>
              <div><span className="gr mu">New organisers</span><b className="b num">{Number(today.new_organisers || 0).toLocaleString()}</b></div>
              <div><span className="gr mu">Live events</span><b className="b num">{Number(data.live_events_count || 0).toLocaleString()}</b></div>
              <div><span className="gr mu">Pending withdrawals</span><b className="b num">{Number(today.pending_payouts ?? data.pending_payouts_count ?? 0).toLocaleString()}</b></div>
              <div><span className="gr mu">Failed payments today</span><b className="b num">{Number(today.failed_payments || 0).toLocaleString()}</b></div>
            </div>
          </div>
        </div>
      </div>

      <div className="two mt32">
        <div>
          <div className="row sb wrap g8">
            <h2>Last withdrawals</h2>
            <Link href="/admin/payouts" className="row" style={{ gap: 4, color: "var(--in)", fontWeight: 600, fontSize: 14 }}>
              All withdrawals <ArrowRight className="i" style={{ width: 16, height: 16 }} />
            </Link>
          </div>
          {recentPayouts.length === 0 ? (
            <div className="bx mt12 adm-empty">
              <b>No withdrawals yet.</b>
              <p className="mu sm mt4">Organiser payout requests will appear here.</p>
            </div>
          ) : (
            <div className="ls mt8">
              {recentPayouts.slice(0, 6).map((payout: any) => (
                <Link key={payout.id} href="/admin/payouts">
                  <span className="gr">
                    <h4>{payout.organizer_name || "Organiser"}</h4>
                    <p className="mu sm">
                      {naira(payout.amount)} · {payout.requested_at ? formatLagosDateTime(payout.requested_at) : "—"}
                    </p>
                  </span>
                  <span className={tagClass(payout.status)}>{statusLabel(payout.status)}</span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="row sb wrap g8">
            <h2>Event visits &amp; sales</h2>
            <Link href="/admin/events" className="row" style={{ gap: 4, color: "var(--in)", fontWeight: 600, fontSize: 14 }}>
              All events <ArrowRight className="i" style={{ width: 16, height: 16 }} />
            </Link>
          </div>
          {topEvents.length === 0 ? (
            <div className="bx mt12 adm-empty">
              <b>No events yet.</b>
              <p className="mu sm mt4">Published events and their visits will appear here.</p>
            </div>
          ) : (
            <div className="ls mt8">
              {topEvents.map((ev: any) => (
                <Link key={ev.id} href={`/admin/events/${ev.id}/edit`}>
                  <span className="gr">
                    <h4>{ev.title}</h4>
                    <p className="mu sm">
                      {Number(ev.page_views || 0).toLocaleString()} visits · {Number(ev.tickets_sold || 0).toLocaleString()} tickets · {ev.conversion_percent || 0}% visits to buyers
                    </p>
                  </span>
                  <span className="tag g">{String(ev.status || "").replace("_", " ")}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
