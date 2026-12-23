"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "react-hot-toast";
import {
  ArrowLeft, Copy, Link2, KeyRound, Mail, Lock, ShieldCheck, Trash2, RefreshCw, Ban, CheckCircle2,
} from "lucide-react";
import { useSession } from "@/context/AuthContext";
import {
  createPrivateCode,
  createPrivateInvitation,
  createPrivateLink,
  deletePrivateCode,
  deletePrivateInvitation,
  deletePrivateLink,
  getPrivateAccess,
  privateCodeAction,
  privateInvitationAction,
  privateLinkAction,
} from "@/lib/api/privateAccess";

const formatDate = (value?: string | null) => {
  if (!value) return "No expiry";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "No expiry";
  return d.toLocaleString("en-GB", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
    timeZone: "Africa/Lagos",
  });
};

const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Copied");
  } catch {
    window.prompt("Copy this link", text);
  }
};

export default function EventPrivateAccessPage() {
  const params = useParams();
  const id = params?.id as string;
  const { data: session, status } = useSession();
  const token = session?.accessToken as string | undefined;

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [linkForm, setLinkForm] = useState({ label: "", max_redemptions: "", expires_at: "", ticket_type_ids: [] as number[] });
  const [codeForm, setCodeForm] = useState({ code: "", label: "", max_redemptions: "", expires_at: "", ticket_type_ids: [] as number[] });
  const [inviteForm, setInviteForm] = useState({ name: "", email: "", allowance: "1", expires_at: "", ticket_type_ids: [] as number[] });

  const load = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true);
    try {
      setData(await getPrivateAccess(token, id));
    } catch (err: any) {
      toast.error(err.message || "Could not load private access");
    } finally {
      setLoading(false);
    }
  }, [id, token]);

  useEffect(() => {
    if (status !== "loading") load();
  }, [load, status]);

  const ticketTypes = useMemo(() => data?.ticket_types || [], [data]);
  const restrictedTypes = ticketTypes.filter((t: any) => t.is_private);

  const toIso = (value: string) => (value ? new Date(value).toISOString() : null);
  const toggleTicketType = (list: number[], ttId: number) =>
    list.includes(ttId) ? list.filter((x) => x !== ttId) : [...list, ttId];

  const run = async (fn: () => Promise<any>, okMessage: string) => {
    if (!token) return;
    setBusy(true);
    try {
      await fn();
      toast.success(okMessage);
      await load();
    } catch (err: any) {
      toast.error(err.message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const submitLink = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await createPrivateLink(token!, id, {
        label: linkForm.label,
        max_redemptions: Number(linkForm.max_redemptions) || 0,
        expires_at: toIso(linkForm.expires_at),
        ticket_type_ids: linkForm.ticket_type_ids,
      });
      setLinkForm({ label: "", max_redemptions: "", expires_at: "", ticket_type_ids: [] });
    }, "Private link created");
  };

  const submitCode = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await createPrivateCode(token!, id, {
        code: codeForm.code,
        label: codeForm.label,
        max_redemptions: Number(codeForm.max_redemptions) || 0,
        expires_at: toIso(codeForm.expires_at),
        ticket_type_ids: codeForm.ticket_type_ids,
      });
      setCodeForm({ code: "", label: "", max_redemptions: "", expires_at: "", ticket_type_ids: [] });
    }, "Access code created");
  };

  const submitInvite = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await createPrivateInvitation(token!, id, {
        name: inviteForm.name,
        email: inviteForm.email,
        allowance: Number(inviteForm.allowance) || 1,
        expires_at: toIso(inviteForm.expires_at),
        ticket_type_ids: inviteForm.ticket_type_ids,
      });
      setInviteForm({ name: "", email: "", allowance: "1", expires_at: "", ticket_type_ids: [] });
    }, "Invitation sent");
  };

  const TicketPicker = ({ value, onChange }: { value: number[]; onChange: (ids: number[]) => void }) => (
    <div className="space-y-1">
      <p className="text-xs font-semibold text-muted-foreground">
        Applies to private ticket categories (leave all unticked to allow every private category)
      </p>
      <div className="flex flex-wrap gap-2">
        {restrictedTypes.length === 0 ? (
          <span className="text-xs text-muted-foreground">
            No private ticket categories yet. Mark tiers as Private in the event editor to restrict them.
          </span>
        ) : (
          restrictedTypes.map((tt: any) => (
            <label
              key={tt.id}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                value.includes(tt.id) ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"
              }`}
            >
              <input
                type="checkbox"
                className="accent-primary"
                checked={value.includes(tt.id)}
                onChange={() => onChange(toggleTicketType(value, tt.id))}
              />
              {tt.name}
            </label>
          ))
        )}
      </div>
    </div>
  );

  if (loading && !data) {
    return <p className="text-sm text-muted-foreground">Loading private access...</p>;
  }
  if (!data) {
    return <p className="text-sm text-muted-foreground">Private access details are not available.</p>;
  }

  const ev = data.event;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={`/organizer/events/${id}/overview`}
          className="p-2 hover:bg-secondary rounded-lg text-muted-foreground transition-colors"
          title="Back to event"
        >
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Private Access</h1>
          <p className="text-sm text-muted-foreground">
            Control who can discover {ev.title} and unlock private ticket categories.
          </p>
        </div>
      </div>

      <section className="bg-card border border-border rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-primary" />
          <h2 className="font-bold text-foreground">Event visibility</h2>
          <span className={`ml-auto text-xs font-bold px-2.5 py-1 rounded-full ${ev.visibility === "PRIVATE" ? "bg-primary/10 text-primary" : "bg-secondary text-muted-foreground"}`}>
            {ev.visibility === "PRIVATE" ? "Private event" : "Public event"}
          </span>
        </div>
        {ev.visibility === "PRIVATE" ? (
          <div className="text-sm text-muted-foreground space-y-2">
            <p>
              This event is hidden from Explore, search, the homepage, your organiser page and the sitemap. Share the private link below with your guests.
            </p>
            {ev.private_url && (
              <div className="flex flex-wrap items-center gap-2">
                <code className="px-3 py-2 rounded-lg bg-secondary text-foreground text-xs break-all">{ev.private_url}</code>
                <button type="button" onClick={() => copyText(ev.private_url)} className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold inline-flex items-center gap-1.5">
                  <Copy className="w-3.5 h-3.5" /> Copy link
                </button>
              </div>
            )}
            <p>{ev.has_password ? "This event also has a password. Guests must enter it before viewing the event." : "No event password is set."}</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            This event is public. Any private ticket categories you mark as Private in the event editor stay locked until a guest enters an access code, opens a private link or uses a personal invitation.
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {restrictedTypes.length === 0
            ? "You have no private ticket categories yet."
            : `${restrictedTypes.length} private ticket ${restrictedTypes.length === 1 ? "category" : "categories"}: ${restrictedTypes.map((t: any) => t.name).join(", ")}`}
        </p>
      </section>

      <section className="bg-card border border-border rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Link2 className="w-5 h-5 text-primary" />
          <h2 className="font-bold text-foreground">Private links</h2>
        </div>
        <form onSubmit={submitLink} className="grid sm:grid-cols-2 gap-3">
          <input value={linkForm.label} onChange={(e) => setLinkForm({ ...linkForm, label: e.target.value })} placeholder="Label (e.g. VIP guests)" className="px-3 py-2 rounded-lg border border-border bg-background text-sm" />
          <input type="number" min="0" value={linkForm.max_redemptions} onChange={(e) => setLinkForm({ ...linkForm, max_redemptions: e.target.value })} placeholder="Ticket limit (0 = unlimited)" className="px-3 py-2 rounded-lg border border-border bg-background text-sm" />
          <div className="sm:col-span-2">
            <label className="text-xs text-muted-foreground block mb-1">Expiry (optional, Africa/Lagos)</label>
            <input type="datetime-local" value={linkForm.expires_at} onChange={(e) => setLinkForm({ ...linkForm, expires_at: e.target.value })} className="px-3 py-2 rounded-lg border border-border bg-background text-sm w-full sm:w-auto" />
          </div>
          <div className="sm:col-span-2">
            <TicketPicker value={linkForm.ticket_type_ids} onChange={(ids) => setLinkForm({ ...linkForm, ticket_type_ids: ids })} />
          </div>
          <div className="sm:col-span-2">
            <button disabled={busy} className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-bold disabled:opacity-60">
              Create private link
            </button>
          </div>
        </form>
        <div className="space-y-2">
          {(data.links || []).map((link: any) => (
            <div key={link.id} className="border border-border rounded-xl p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-sm text-foreground">{link.label || "Private link"}</span>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${link.is_active ? "bg-green-100 text-green-700" : "bg-secondary text-muted-foreground"}`}>
                  {link.is_active ? "Active" : "Disabled"}
                </span>
                <span className="text-xs text-muted-foreground ml-auto">
                  {link.redemption_count}{link.max_redemptions ? ` / ${link.max_redemptions}` : ""} tickets · {formatDate(link.expires_at)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <code className="px-2 py-1 rounded bg-secondary text-xs break-all flex-1 min-w-[200px]">{link.url}</code>
                <button type="button" onClick={() => copyText(link.url)} className="p-2 rounded-lg border border-border hover:bg-secondary" title="Copy link"><Copy className="w-4 h-4" /></button>
                <button type="button" disabled={busy} onClick={() => run(() => privateLinkAction(token!, id, link.id, link.is_active ? "deactivate" : "activate"), link.is_active ? "Link disabled" : "Link enabled")} className="p-2 rounded-lg border border-border hover:bg-secondary" title={link.is_active ? "Disable" : "Enable"}>
                  {link.is_active ? <Ban className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                </button>
                <button type="button" disabled={busy} onClick={() => run(() => deletePrivateLink(token!, id, link.id), "Link deleted")} className="p-2 rounded-lg border border-border text-destructive hover:bg-destructive/10" title="Delete"><Trash2 className="w-4 h-4" /></button>
              </div>
              <p className="text-xs text-muted-foreground">
                {(link.ticket_types || []).length ? `Ticket categories: ${link.ticket_types.map((t: any) => t.name).join(", ")}` : "Covers every private ticket category"}
              </p>
            </div>
          ))}
          {(data.links || []).length === 0 && <p className="text-sm text-muted-foreground">No private links yet.</p>}
        </div>
      </section>

      <section className="bg-card border border-border rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-primary" />
          <h2 className="font-bold text-foreground">Access codes</h2>
        </div>
        <form onSubmit={submitCode} className="grid sm:grid-cols-2 gap-3">
          <input value={codeForm.code} onChange={(e) => setCodeForm({ ...codeForm, code: e.target.value.toUpperCase() })} placeholder="Code (leave blank to generate)" className="px-3 py-2 rounded-lg border border-border bg-background text-sm uppercase" />
          <input value={codeForm.label} onChange={(e) => setCodeForm({ ...codeForm, label: e.target.value })} placeholder="Label (e.g. Press)" className="px-3 py-2 rounded-lg border border-border bg-background text-sm" />
          <input type="number" min="0" value={codeForm.max_redemptions} onChange={(e) => setCodeForm({ ...codeForm, max_redemptions: e.target.value })} placeholder="Ticket limit (0 = unlimited)" className="px-3 py-2 rounded-lg border border-border bg-background text-sm" />
          <div>
            <label className="text-xs text-muted-foreground block mb-1">Expiry (optional)</label>
            <input type="datetime-local" value={codeForm.expires_at} onChange={(e) => setCodeForm({ ...codeForm, expires_at: e.target.value })} className="px-3 py-2 rounded-lg border border-border bg-background text-sm w-full" />
          </div>
          <div className="sm:col-span-2">
            <TicketPicker value={codeForm.ticket_type_ids} onChange={(ids) => setCodeForm({ ...codeForm, ticket_type_ids: ids })} />
          </div>
          <div className="sm:col-span-2">
            <button disabled={busy} className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-bold disabled:opacity-60">
              Create access code
            </button>
          </div>
        </form>
        <div className="space-y-2">
          {(data.codes || []).map((c: any) => (
            <div key={c.id} className="border border-border rounded-xl p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <code className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary font-bold tracking-wider">{c.code}</code>
                <span className="text-sm text-foreground">{c.label || "Access code"}</span>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${c.is_active ? "bg-green-100 text-green-700" : "bg-secondary text-muted-foreground"}`}>
                  {c.is_active ? "Active" : "Disabled"}
                </span>
                <span className="text-xs text-muted-foreground ml-auto">
                  {c.redemption_count}{c.max_redemptions ? ` / ${c.max_redemptions}` : ""} tickets · {formatDate(c.expires_at)}
                </span>
                <button type="button" onClick={() => copyText(c.code)} className="p-2 rounded-lg border border-border hover:bg-secondary" title="Copy code"><Copy className="w-4 h-4" /></button>
                <button type="button" disabled={busy} onClick={() => run(() => privateCodeAction(token!, id, c.id, c.is_active ? "deactivate" : "activate"), c.is_active ? "Code disabled" : "Code enabled")} className="p-2 rounded-lg border border-border hover:bg-secondary" title={c.is_active ? "Disable" : "Enable"}>
                  {c.is_active ? <Ban className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                </button>
                <button type="button" disabled={busy} onClick={() => run(() => deletePrivateCode(token!, id, c.id), "Code deleted")} className="p-2 rounded-lg border border-border text-destructive hover:bg-destructive/10" title="Delete"><Trash2 className="w-4 h-4" /></button>
              </div>
              <p className="text-xs text-muted-foreground">
                {(c.ticket_types || []).length ? `Ticket categories: ${c.ticket_types.map((t: any) => t.name).join(", ")}` : "Covers every private ticket category"}
              </p>
            </div>
          ))}
          {(data.codes || []).length === 0 && <p className="text-sm text-muted-foreground">No access codes yet.</p>}
        </div>
      </section>

      <section className="bg-card border border-border rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Mail className="w-5 h-5 text-primary" />
          <h2 className="font-bold text-foreground">Personal invitations</h2>
        </div>
        <p className="text-xs text-muted-foreground">
          Invitations are tied to the invited email address. The guest must sign in or check out with that email to use the invitation.
        </p>
        <form onSubmit={submitInvite} className="grid sm:grid-cols-2 gap-3">
          <input required value={inviteForm.name} onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })} placeholder="Guest name" className="px-3 py-2 rounded-lg border border-border bg-background text-sm" />
          <input required type="email" value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} placeholder="Guest email" className="px-3 py-2 rounded-lg border border-border bg-background text-sm" />
          <input type="number" min="1" value={inviteForm.allowance} onChange={(e) => setInviteForm({ ...inviteForm, allowance: e.target.value })} placeholder="Ticket allowance" className="px-3 py-2 rounded-lg border border-border bg-background text-sm" />
          <div>
            <label className="text-xs text-muted-foreground block mb-1">Expiry (optional)</label>
            <input type="datetime-local" value={inviteForm.expires_at} onChange={(e) => setInviteForm({ ...inviteForm, expires_at: e.target.value })} className="px-3 py-2 rounded-lg border border-border bg-background text-sm w-full" />
          </div>
          <div className="sm:col-span-2">
            <TicketPicker value={inviteForm.ticket_type_ids} onChange={(ids) => setInviteForm({ ...inviteForm, ticket_type_ids: ids })} />
          </div>
          <div className="sm:col-span-2">
            <button disabled={busy} className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-bold disabled:opacity-60">
              Send invitation
            </button>
          </div>
        </form>
        <div className="space-y-2">
          {(data.invitations || []).map((inv: any) => (
            <div key={inv.id} className="border border-border rounded-xl p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-sm text-foreground">{inv.name}</span>
                <span className="text-xs text-muted-foreground">{inv.email}</span>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                  inv.status === "ACCEPTED" ? "bg-green-100 text-green-700" :
                  inv.status === "PENDING" ? "bg-amber-100 text-amber-700" :
                  "bg-secondary text-muted-foreground"
                }`}>
                  {inv.status}
                </span>
                <span className="text-xs text-muted-foreground ml-auto">
                  {inv.redemption_count} / {inv.allowance} tickets · {formatDate(inv.expires_at)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <code className="px-2 py-1 rounded bg-secondary text-xs break-all flex-1 min-w-[200px]">{inv.url}</code>
                <button type="button" onClick={() => copyText(inv.url)} className="p-2 rounded-lg border border-border hover:bg-secondary" title="Copy invitation link"><Copy className="w-4 h-4" /></button>
                {inv.status !== "REVOKED" && (
                  <>
                    <button type="button" disabled={busy} onClick={() => run(() => privateInvitationAction(token!, id, inv.id, "resend"), "Invitation resent")} className="p-2 rounded-lg border border-border hover:bg-secondary" title="Resend invitation email"><RefreshCw className="w-4 h-4" /></button>
                    <button type="button" disabled={busy} onClick={() => run(() => privateInvitationAction(token!, id, inv.id, "revoke"), "Invitation revoked")} className="p-2 rounded-lg border border-border hover:bg-secondary" title="Revoke invitation"><Ban className="w-4 h-4" /></button>
                  </>
                )}
                <button type="button" disabled={busy} onClick={() => run(() => deletePrivateInvitation(token!, id, inv.id), "Invitation deleted")} className="p-2 rounded-lg border border-border text-destructive hover:bg-destructive/10" title="Delete invitation"><Trash2 className="w-4 h-4" /></button>
              </div>
              <p className="text-xs text-muted-foreground">
                {(inv.ticket_types || []).length ? `Ticket categories: ${inv.ticket_types.map((t: any) => t.name).join(", ")}` : "Covers every private ticket category"}
              </p>
            </div>
          ))}
          {(data.invitations || []).length === 0 && <p className="text-sm text-muted-foreground">No invitations sent yet.</p>}
        </div>
      </section>
    </div>
  );
}
