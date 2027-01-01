"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle, ArrowRight, BadgeCheck, Banknote, HeartHandshake,
  Image as ImageIcon, Loader2, MessageSquare, RefreshCw,
} from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatLagosDateTime } from "@/lib/time";

type QueueKey = "all" | "verification" | "ambassadors" | "gallery" | "payouts" | "support";

type QueueItem = {
  key: Exclude<QueueKey, "all">;
  id: string | number;
  title: string;
  subtitle: string;
  meta?: string;
  href: string;
};

type QueueCounts = Record<Exclude<QueueKey, "all">, number>;

const EMPTY_COUNTS: QueueCounts = {
  verification: 0,
  ambassadors: 0,
  gallery: 0,
  payouts: 0,
  support: 0,
};

const TABS: { key: QueueKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "verification", label: "Badge requests" },
  { key: "ambassadors", label: "Ambassador applications" },
  { key: "gallery", label: "Reported photos" },
  { key: "payouts", label: "Withdrawal issues" },
  { key: "support", label: "Messages" },
];

function naira(kobo: number) {
  return `₦${Math.round((Number(kobo) || 0) / 100).toLocaleString("en-NG")}`;
}

function safeArray(json: any) {
  if (Array.isArray(json)) return json;
  return Array.isArray(json?.results) ? json.results : [];
}

export default function AdminNeedsALookPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [tab, setTab] = useState<QueueKey>("all");
  const [items, setItems] = useState<QueueItem[]>([]);
  const [counts, setCounts] = useState<QueueCounts>(EMPTY_COUNTS);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    const headers = { Authorization: `Bearer ${token}` };
    const get = async (path: string) => {
      const res = await fetch(`${API_URL}${path}`, { headers, cache: "no-store" });
      if (!res.ok) throw new Error(`${path} failed (${res.status})`);
      return res.json();
    };

    try {
      const [verifications, ambassadors, gallery, payouts, support] = await Promise.all([
        get("/admin/organizer-verifications/").catch(() => []),
        get("/admin/ambassadors/?status=PENDING").catch(() => ({ applications: [], counts: {} })),
        get("/admin/gallery/reported/").catch(() => []),
        get("/admin/payouts_list/").catch(() => []),
        get("/support-tickets/").catch(() => []),
      ]);

      const next: QueueItem[] = [];

      const pendingVerifications = safeArray(verifications).filter((v: any) => {
        const status = String(v.status || "").toLowerCase();
        return !["verified", "rejected", "unverified"].includes(status);
      });
      for (const v of pendingVerifications) {
        next.push({
          key: "verification",
          id: `v-${v.id}`,
          title: v.company_name || v.user_email || `Organiser #${v.id}`,
          subtitle: v.user_email ? `Badge request from ${v.user_email}` : "Organiser badge request",
          meta: v.status,
          href: `/admin/organizers/${v.organizer}`,
        });
      }

      const ambassadorRows = safeArray(ambassadors?.applications ?? ambassadors);
      for (const a of ambassadorRows) {
        next.push({
          key: "ambassadors",
          id: `a-${a.id}`,
          title: a.full_name || a.email || `Application #${a.id}`,
          subtitle: a.email ? `${a.email} applied to be an ambassador` : "Ambassador application",
          meta: a.created_at ? formatLagosDateTime(a.created_at) : a.status,
          href: "/admin/ambassadors",
        });
      }

      for (const g of safeArray(gallery)) {
        next.push({
          key: "gallery",
          id: `g-${g.id}`,
          title: g.caption || g.event_title || `Gallery upload #${g.id}`,
          subtitle: `${g.event_title ? `${g.event_title} · ` : ""}${g.report_reason || "Reported by a visitor"}`,
          meta: g.created_at ? formatLagosDateTime(g.created_at) : undefined,
          href: "/admin/gallery",
        });
      }

      const payoutRows = safeArray(payouts).filter((p: any) => {
        const status = String(p.status || "").toUpperCase();
        if (p.admin_resolved) return false;
        return status === "FAILED" || status === "PROCESSING" || status === "PENDING";
      });
      for (const p of payoutRows) {
        const failed = String(p.status || "").toUpperCase() === "FAILED";
        next.push({
          key: "payouts",
          id: `p-${p.id}`,
          title: `${p.organizer_name || "Organiser"} · ${naira(p.amount)}`,
          subtitle: failed
            ? `Failed withdrawal${p.failure_reason ? `: ${p.failure_reason}` : ""}`
            : `Withdrawal ${String(p.status || "").toLowerCase()}`,
          meta: p.requested_at ? formatLagosDateTime(p.requested_at) : undefined,
          href: "/admin/payouts",
        });
      }

      const openSupport = safeArray(support).filter((t: any) =>
        ["OPEN", "IN_PROGRESS"].includes(String(t.status || "").toUpperCase())
      );
      for (const t of openSupport) {
        next.push({
          key: "support",
          id: `s-${t.id}`,
          title: t.issue_type || `Support ticket #${t.id}`,
          subtitle: `From ${t.user_name || t.user_email || "a CirclePass user"}`,
          meta: t.created_at ? formatLagosDateTime(t.created_at) : t.status,
          href: "/admin/support",
        });
      }

      const nextCounts: QueueCounts = {
        verification: pendingVerifications.length,
        ambassadors: ambassadorRows.length,
        gallery: safeArray(gallery).length,
        payouts: payoutRows.length,
        support: openSupport.length,
      };
      setItems(next);
      setCounts(nextCounts);
    } catch (err: any) {
      setError(err?.message || "Could not load the admin queues.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const visible = useMemo(
    () => (tab === "all" ? items : items.filter((item) => item.key === tab)),
    [items, tab]
  );

  const total = items.length;

  return (
    <div>
      <div className="row sb wrap g8">
        <div>
          <h1>Needs a look</h1>
          <p className="mu mt4">Badge requests, ambassador applications, reported photos, withdrawal issues and open messages.</p>
        </div>
        <button
          type="button"
          className="bt w2 s"
          onClick={() => setReloadKey((key) => key + 1)}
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

      <div className="adm-pills mt24" role="tablist" aria-label="Queue filter">
        {TABS.map((t) => {
          const count = t.key === "all" ? total : counts[t.key];
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              className={`adm-pill${tab === t.key ? " on" : ""}`}
              onClick={() => setTab(t.key)}
            >
              {t.label}
              <span>{count}</span>
            </button>
          );
        })}
      </div>

      {loading && items.length === 0 ? (
        <div className="adm-state">
          <Loader2 className="i spin" aria-hidden="true" />
          <p>Loading what needs a look…</p>
        </div>
      ) : visible.length === 0 ? (
        <div className="bx mt24 adm-empty">
          <b>{tab === "all" ? "Nothing needs a look right now." : "Nothing in this queue right now."}</b>
          <p className="mu sm mt4">
            New applications, reports and messages will appear here as they arrive.
          </p>
        </div>
      ) : (
        <div className="bx mt24" style={{ padding: "8px 18px" }}>
          <div className="ls">
            {visible.map((item) => {
              const Icon =
                item.key === "verification" ? BadgeCheck :
                item.key === "ambassadors" ? HeartHandshake :
                item.key === "gallery" ? ImageIcon :
                item.key === "payouts" ? Banknote : MessageSquare;
              return (
                <Link key={item.id} href={item.href} className="adm-queue-row">
                  <span className="cp-search-icon"><Icon className="h-[19px] w-[19px]" /></span>
                  <span className="gr" style={{ minWidth: 0 }}>
                    <h4>{item.title}</h4>
                    <p className="mu sm">{item.subtitle}</p>
                  </span>
                  {item.meta && <span className="tag g">{item.meta}</span>}
                  <ArrowRight className="i" style={{ width: 18, height: 18, color: "var(--mu)" }} />
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
