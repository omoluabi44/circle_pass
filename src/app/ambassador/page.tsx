"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { Copy, QrCode, Share2, Loader2, Wallet, ArrowUpRight } from "lucide-react";
import { toast } from "react-hot-toast";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";

function money(kobo: number) {
  return `₦${Math.round((kobo || 0) / 100).toLocaleString("en-NG")}`;
}

export default function AmbassadorDashboardPage() {
  const { data: session, status } = useSession();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [qrOpen, setQrOpen] = useState(false);

  useEffect(() => {
    if (status === "loading") return;
    const token = (session as any)?.accessToken;
    if (!token) {
      setLoading(false);
      return;
    }
    fetch(`${API_URL}/ambassadors/me/`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => res.json())
      .then((json) => setData(json))
      .catch(() => setData({ status: "NONE" }))
      .finally(() => setLoading(false));
  }, [session, status]);

  const app = data?.application;
  const totals = data?.totals || {};
  const link = app?.link || "";
  const organisers = data?.organisers || [];
  const history = data?.history || [];
  const code = app?.code || "";

  const shareText = useMemo(() => {
    if (!link) return "";
    return `Join CirclePass as an organiser through my ambassador link: ${link}`;
  }, [link]);

  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Ambassador link copied");
    } catch {
      toast.error("Could not copy the link. Select and copy it manually.");
    }
  };

  const shareLink = async () => {
    if (!link) return;
    if (typeof navigator !== "undefined" && (navigator as any).share) {
      try {
        await (navigator as any).share({ title: "CirclePass Ambassadors", text: shareText, url: link });
        return;
      } catch {
        // fall through to copy
      }
    }
    await copyLink();
  };

  if (loading || status === "loading") {
    return (
      <div className="cp-public">
        <main className="pgin">
          <div className="w" style={{ paddingBlock: 64 }}>
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        </main>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="cp-public">
        <main className="pgin">
          <div className="w" style={{ paddingBlock: "clamp(48px,7vw,96px)", maxWidth: 760 }}>
            <h1>Ambassador page</h1>
            <p className="lead mt16">Sign in with the email you applied with to open your ambassador page.</p>
            <div className="row wrap g8 mt24">
              <Link href="/login" className="bt">Sign in</Link>
              <Link href="/ambassadors" className="bt w2">Ambassador programme</Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (data?.status === "NONE") {
    return (
      <div className="cp-public">
        <main className="pgin">
          <div className="w" style={{ paddingBlock: "clamp(48px,7vw,96px)", maxWidth: 760 }}>
            <h1>Ambassador page</h1>
            <p className="lead mt16">This account has not applied to the ambassador programme yet.</p>
            <div className="row wrap g8 mt24">
              <Link href="/ambassadors" className="bt">Become an ambassador</Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (data?.status === "PENDING") {
    return (
      <div className="cp-public">
        <main className="pgin">
          <div className="w" style={{ paddingBlock: "clamp(48px,7vw,96px)", maxWidth: 760 }}>
            <span className="tag">Waiting</span>
            <h1 className="mt16">Hello, {app?.full_name}</h1>
            <p className="lead mt16">
              Your ambassador application is waiting for review. The CirclePass team will email you when it is approved or if we need more details.
            </p>
            <div className="bx mt24">
              <p className="mu sm">Application email</p>
              <p className="b mt4">{app?.email}</p>
              <p className="mu sm mt16">State</p>
              <p className="b mt4">{app?.state || "Not provided"}</p>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (data?.status === "DECLINED") {
    return (
      <div className="cp-public">
        <main className="pgin">
          <div className="w" style={{ paddingBlock: "clamp(48px,7vw,96px)", maxWidth: 760 }}>
            <span className="tag no">Not approved</span>
            <h1 className="mt16">Hello, {app?.full_name}</h1>
            <p className="lead mt16">
              Your ambassador application was not approved this time. You can apply again from the ambassador programme page if your details change.
            </p>
            <Link href="/ambassadors" className="bt mt24">Ambassador programme</Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="cp-public">
      <main className="pgin">
        <div className="w" style={{ paddingBlock: "28px 100px", maxWidth: 1040 }}>
          <span className="tag ok">Approved ambassador</span>
          <h1 className="mt16">Hello, {app?.full_name}</h1>

          <div className="two mt24" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,320px),1fr))", gap: 18 }}>
            <div className="bx ind" style={{ borderRadius: 28, padding: 32 }}>
              <p className="mu">Ready to withdraw</p>
              <p className="num" style={{ fontSize: "clamp(48px,6vw,72px)", fontWeight: 650, letterSpacing: "-.055em", lineHeight: 1.1 }}>
                {money(totals.available_kobo || 0)}
              </p>
              <div className="mt16">
                <button
                  type="button"
                  className="bt wh"
                  disabled
                  title="Withdrawals open once you have an available balance and the ambassador payout flow is live."
                >
                  <Wallet className="h-4 w-4" /> Withdraw
                </button>
                <p className="sm mt8" style={{ color: "rgba(255,255,255,.82)" }}>
                  Nothing to withdraw yet. Money becomes ready 7 days after an event ends.
                </p>
              </div>
            </div>

            <div className="bx" style={{ borderRadius: 28 }}>
              <div className="row sb">
                <h3>Starter</h3>
                <span className="tag">₦5 on every ₦1,000 of tickets</span>
              </div>
              <div className="mt24">
                <div className="row sb sm" style={{ marginBottom: 7 }}>
                  <span className="b">To Silver</span>
                  <span className="num mu">₦500,000 to go</span>
                </div>
                <div className="br"><i style={{ width: "0%" }} /></div>
              </div>
              <p className="mu sm mt16">At Silver you earn ₦6.25 on every ₦1,000 of tickets.</p>
            </div>
          </div>

          <div className="bx mt16">
            <div className="nm">
              <div><b className="num vi">{money(totals.waiting_kobo || 0)}</b><span>waiting</span></div>
              <div><b className="num vi">{money(totals.sent_kobo || 0)}</b><span>sent to your bank</span></div>
              <div><b className="num vi">{totals.organisers_count ?? organisers.length}</b><span>organisers</span></div>
            </div>
            <p className="mu sm mt12">Money is ready 7 days after an event ends. Ambassadors earn on tickets, not votes.</p>
          </div>

          <div className="bx tin mt16">
            <div className="row sb wrap g16">
              <div className="row g16">
                <span style={{ background: "#fff", borderRadius: 14, padding: 8, width: 88 }}>
                  {link ? <QRCodeSVG value={link} size={72} /> : null}
                </span>
                <div>
                  <h3>Your link</h3>
                  <p className="mu" style={{ wordBreak: "break-all" }}>{link || "Your code will appear once approved."}</p>
                  {code && <p className="mu sm mt4">Code {code}</p>}
                </div>
              </div>
              <div className="row wrap g8">
                <button type="button" className="bt s" onClick={copyLink} disabled={!link}>
                  <Copy className="h-4 w-4" /> Copy link
                </button>
                <button type="button" className="bt wh s" onClick={shareLink} disabled={!link}>
                  <Share2 className="h-4 w-4" /> Share
                </button>
                <button type="button" className="bt wh s" onClick={() => setQrOpen(true)} disabled={!link}>
                  <QrCode className="h-4 w-4" /> QR
                </button>
              </div>
            </div>
          </div>

          <div className="g2 st mt32">
            <div>
              <h3>My organisers</h3>
              {organisers.length === 0 ? (
                <div className="bx mt8">
                  <p className="mu">No organisers yet. Share your link and they will appear here once they join CirclePass.</p>
                </div>
              ) : (
                <div className="ls mt8">
                  {organisers.map((o: any) => (
                    <div key={o.id || o.name}>
                      <span className="av">{String(o.name || "O").slice(0, 1).toUpperCase()}</span>
                      <span className="gr">
                        <h4>{o.name}</h4>
                        <p className="mu sm">{o.earn_until ? `You earn until ${o.earn_until}` : o.subtitle}</p>
                      </span>
                      <b className="b num">{money(o.amount_kobo)}</b>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h3>History</h3>
              {history.length === 0 ? (
                <div className="bx mt8">
                  <p className="mu">No earnings yet. When an organiser you introduced sells tickets, it will show here.</p>
                </div>
              ) : (
                <div className="ls mt8">
                  {history.map((h: any) => (
                    <div key={h.id || h.title}>
                      <span className="gr">
                        <h4>{h.title}</h4>
                        <p className="mu sm">{h.subtitle}</p>
                      </span>
                      <b className="b num">{h.amount_kobo >= 0 ? "+ " : "− "}{money(Math.abs(h.amount_kobo || 0))}</b>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="row mt32">
            <Link href="/ambassador-terms" className="lk">Read the ambassador terms</Link>
            <span className="mu">·</span>
            <Link href="/dashboard" className="lk row g8">Back to dashboard <ArrowUpRight className="h-4 w-4" /></Link>
          </div>
        </div>
      </main>

      {qrOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ambassador QR code"
          onClick={() => setQrOpen(false)}
          style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(16,14,36,.55)", display: "grid", placeItems: "center", padding: 20 }}
        >
          <div className="bx" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 360, width: "100%", textAlign: "center" }}>
            <h3>Your QR code</h3>
            <p className="mu sm mt4">Let an organiser scan this to open your link.</p>
            <div className="row mt24" style={{ justifyContent: "center" }}>
              {link ? <QRCodeSVG value={link} size={220} /> : null}
            </div>
            <button type="button" className="bt w2 s mt24" onClick={() => setQrOpen(false)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
