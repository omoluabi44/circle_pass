"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { toast } from "react-hot-toast";
import { Copy, MailPlus, Pause, Play, Send, XCircle } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import {
  formatNaira,
  getPromoterOverview,
  invitePromoter,
  promoterInvitationAction,
  promoterPartnershipAction,
  savePromoterProgramme,
} from "@/lib/api/promoters";

export default function PromoterInvitationsPage() {
  const params = useParams();
  const id = params?.id as string;
  const { data: session, status } = useSession();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  const token = session?.accessToken as string;

  const load = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true);
    try {
      setData(await getPromoterOverview(token, id));
    } catch (err: any) {
      toast.error(err.message || "Could not load promoters");
    } finally {
      setLoading(false);
    }
  }, [id, token]);

  useEffect(() => {
    if (status !== "loading") load();
  }, [load, status]);

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Could not copy");
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    try {
      await invitePromoter(token, id, { name, email });
      toast.success("Invitation sent");
      setName("");
      setEmail("");
      await load();
    } catch (err: any) {
      toast.error(err.message || "Could not send invitation");
    } finally {
      setBusy(false);
    }
  };

  const enableProgramme = async () => {
    if (!token) return;
    setBusy(true);
    try {
      await savePromoterProgramme(token, id, { enabled: true });
      toast.success("Promoter programme enabled");
      await load();
    } catch (err: any) {
      toast.error(err.message || "Could not enable programme");
    } finally {
      setBusy(false);
    }
  };

  const invitationAction = async (invitationId: number, action: string) => {
    if (!token) return;
    try {
      await promoterInvitationAction(token, id, invitationId, action);
      toast.success(action === "resend" ? "Invitation resent" : "Invitation revoked");
      await load();
    } catch (err: any) {
      toast.error(err.message || "Action failed");
    }
  };

  const partnershipAction = async (partnershipId: number, action: string) => {
    if (!token) return;
    try {
      await promoterPartnershipAction(token, id, partnershipId, action);
      toast.success(`Promoter ${action === "resume" ? "resumed" : action === "pause" ? "paused" : "revoked"}`);
      await load();
    } catch (err: any) {
      toast.error(err.message || "Action failed");
    }
  };

  if (loading && !data) {
    return <p className="text-sm text-muted-foreground">Loading invitations...</p>;
  }
  if (!data) return null;

  const programme = data.programme;
  const invitations = data.invitations || [];
  const promoters = data.promoters || [];

  return (
    <div className="space-y-6">
      {!programme.enabled && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">Enable the promoter programme before sending invitations.</p>
          <button
            onClick={enableProgramme}
            disabled={busy}
            className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-60"
          >
            Enable promoter programme
          </button>
        </div>
      )}

      <section className="bg-card border border-border rounded-2xl p-5">
        <h2 className="text-lg font-bold flex items-center gap-2 mb-4">
          <MailPlus className="w-5 h-5 text-primary" /> Invite a promoter
        </h2>
        <form onSubmit={handleInvite} className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Promoter full name"
            required
            className="px-3 py-2.5 rounded-xl border border-border bg-background text-sm"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Promoter email address"
            required
            className="px-3 py-2.5 rounded-xl border border-border bg-background text-sm"
          />
          <button
            type="submit"
            disabled={busy || !programme.enabled}
            className="px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 disabled:opacity-60"
          >
            Send invitation
          </button>
        </form>
        <p className="text-xs text-muted-foreground mt-3">
          The recipient must accept using a normal CirclePass account with this email address.
          Commission terms shown to them come from your current{" "}
          <a href={`/organizer/events/${id}/promotions/promoters/settings`} className="text-primary hover:underline">
            commission settings
          </a>.
        </p>
      </section>

      <section className="bg-card border border-border rounded-2xl p-5">
        <h2 className="text-lg font-bold mb-4">Invitations</h2>
        {invitations.length === 0 ? (
          <p className="text-sm text-muted-foreground">No invitations sent yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-2 pr-4">Name</th>
                  <th className="py-2 pr-4">Email</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Invite link</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {invitations.map((inv: any) => (
                  <tr key={inv.id} className="border-b border-border/60 last:border-0">
                    <td className="py-3 pr-4 font-semibold">{inv.name}</td>
                    <td className="py-3 pr-4">{inv.email}</td>
                    <td className="py-3 pr-4">{inv.status}</td>
                    <td className="py-3 pr-4">
                      <button
                        onClick={() => copy(inv.invite_url, "Invitation link")}
                        className="inline-flex items-center gap-1 text-primary text-xs font-semibold hover:underline"
                      >
                        <Copy className="w-3.5 h-3.5" /> Copy link
                      </button>
                    </td>
                    <td className="py-3">
                      {inv.status === "PENDING" && (
                        <div className="flex gap-2">
                          <button
                            onClick={() => invitationAction(inv.id, "resend")}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs font-semibold hover:bg-secondary"
                          >
                            <Send className="w-3.5 h-3.5" /> Resend
                          </button>
                          <button
                            onClick={() => invitationAction(inv.id, "revoke")}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Revoke
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="bg-card border border-border rounded-2xl p-5">
        <h2 className="text-lg font-bold mb-4">Accepted promoters</h2>
        {promoters.length === 0 ? (
          <p className="text-sm text-muted-foreground">No accepted promoters yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-2 pr-4">Promoter</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Code / Link</th>
                  <th className="py-2 pr-4">Sales</th>
                  <th className="py-2 pr-4">Pending</th>
                  <th className="py-2 pr-4">Available</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {promoters.map((p: any) => (
                  <tr key={p.id} className="border-b border-border/60 last:border-0 align-top">
                    <td className="py-3 pr-4">
                      <div className="font-semibold">{p.promoter_name}</div>
                      <div className="text-xs text-muted-foreground">{p.promoter_email}</div>
                      {p.terms_pending && (
                        <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          Terms update pending
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4">{p.status}</td>
                    <td className="py-3 pr-4">
                      <div className="font-mono text-xs">{p.code}</div>
                      <button
                        onClick={() => copy(p.link, "Promoter link")}
                        className="inline-flex items-center gap-1 text-primary text-xs font-semibold hover:underline mt-1"
                      >
                        <Copy className="w-3.5 h-3.5" /> Copy link
                      </button>
                    </td>
                    <td className="py-3 pr-4">
                      {p.tickets_sold} tickets · {formatNaira(p.sales_value_kobo)}
                      <div className="text-xs text-muted-foreground">{p.clicks} clicks</div>
                    </td>
                    <td className="py-3 pr-4">{formatNaira(p.pending_kobo)}</td>
                    <td className="py-3 pr-4">{formatNaira(p.available_kobo)}</td>
                    <td className="py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {p.status === "ACTIVE" && (
                          <button
                            onClick={() => partnershipAction(p.id, "pause")}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs font-semibold hover:bg-secondary"
                          >
                            <Pause className="w-3.5 h-3.5" /> Pause
                          </button>
                        )}
                        {p.status === "PAUSED" && (
                          <button
                            onClick={() => partnershipAction(p.id, "resume")}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs font-semibold hover:bg-secondary"
                          >
                            <Play className="w-3.5 h-3.5" /> Resume
                          </button>
                        )}
                        {p.status !== "REVOKED" && (
                          <button
                            onClick={() => partnershipAction(p.id, "revoke")}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Revoke
                          </button>
                        )}
                      </div>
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
