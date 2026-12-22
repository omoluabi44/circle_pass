"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { toast } from "react-hot-toast";
import {
  Megaphone, Users, FileText, BarChart3, Plus, Send, Eye, Trash2,
  Loader2, Search, Download, Upload, X, Pause, Play, RefreshCw,
} from "lucide-react";
import { API_URL } from "@/lib/api/config";

type Tab = "campaigns" | "contacts" | "templates" | "reports";

type Campaign = {
  id: number;
  name: string;
  channel: "EMAIL" | "WHATSAPP" | "SMS";
  segment: string;
  segment_label: string;
  segment_event: number | null;
  segment_tier: number | null;
  event: number | null;
  subject: string;
  body: string;
  status: string;
  recipients_count: number;
  delivered_count: number;
  failed_count: number;
  visits_count: number;
  scheduled_for: string | null;
  sent_at: string | null;
  error_message: string;
  created_at: string;
};

type Template = {
  id: number;
  name: string;
  channel: string;
  subject: string;
  body: string;
  updated_at: string;
};

type Contact = {
  email: string;
  name: string;
  phone: string;
  city: string;
  sources: string[];
  email_opt_in: boolean;
  whatsapp_opt_in: boolean;
  created_at: string;
};

type SegmentOption = { key: string; label: string; count: number };
type EventOption = { id: number; title: string; tiers: { id: number; name: string }[] };

const STATUS_STYLES: Record<string, string> = {
  DRAFT: "bg-muted text-muted-foreground",
  SCHEDULED: "bg-blue-500/10 text-blue-600",
  SENDING: "bg-amber-500/10 text-amber-600",
  SENT: "bg-green-500/10 text-green-600",
  PAUSED: "bg-orange-500/10 text-orange-600",
  CANCELLED: "bg-muted text-muted-foreground",
  FAILED: "bg-red-500/10 text-red-600",
};

function fmtDate(value?: string | null) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString("en-GB", {
      day: "numeric", month: "short", year: "numeric",
      hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos",
    });
  } catch {
    return value;
  }
}

export default function OrganizerMarketingPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;

  const [tab, setTab] = useState<Tab>("campaigns");
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactCounts, setContactCounts] = useState<Record<string, number>>({});
  const [segments, setSegments] = useState<SegmentOption[]>([]);
  const [events, setEvents] = useState<EventOption[]>([]);
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Campaign composer
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    name: "", event: "", channel: "EMAIL", segment: "ALL",
    segment_event: "", segment_tier: "", subject: "", body: "", scheduled_for: "",
  });
  const [testEmail, setTestEmail] = useState("");

  // Contacts
  const [contactSearch, setContactSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [addContactOpen, setAddContactOpen] = useState(false);
  const [newContact, setNewContact] = useState({ email: "", name: "", phone: "", city: "", whatsapp_opt_in: false });
  const importRef = useRef<HTMLInputElement | null>(null);

  // Templates
  const [templateOpen, setTemplateOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<number | null>(null);
  const [templateForm, setTemplateForm] = useState({ name: "", channel: "EMAIL", subject: "", body: "" });

  const authHeaders = useMemo(() => ({ Authorization: `Bearer ${token || ""}` }), [token]);

  const loadCampaigns = async () => {
    if (!token) return;
    const res = await fetch(`${API_URL}/organizer/marketing/campaigns/`, { headers: authHeaders, cache: "no-store" });
    if (res.ok) setCampaigns(await res.json());
  };
  const loadTemplates = async () => {
    if (!token) return;
    const res = await fetch(`${API_URL}/organizer/marketing/templates/`, { headers: authHeaders, cache: "no-store" });
    if (res.ok) setTemplates(await res.json());
  };
  const loadSegments = async (eventId?: string, tierId?: string) => {
    if (!token) return;
    const sp = new URLSearchParams();
    if (eventId) sp.set("event_id", eventId);
    if (tierId) sp.set("tier_id", tierId);
    const res = await fetch(`${API_URL}/organizer/marketing/segments/?${sp.toString()}`, { headers: authHeaders, cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setSegments(data.segments || []);
      setEvents(data.events || []);
    }
  };
  const loadContacts = async (search = contactSearch, source = sourceFilter) => {
    if (!token) return;
    const sp = new URLSearchParams();
    if (search.trim()) sp.set("search", search.trim());
    if (source && source !== "all") sp.set("source", source);
    const res = await fetch(`${API_URL}/organizer/marketing/contacts/?${sp.toString()}`, { headers: authHeaders, cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setContacts(data.contacts || []);
      setContactCounts(data.counts || {});
    }
  };
  const loadReport = async () => {
    if (!token) return;
    const res = await fetch(`${API_URL}/organizer/marketing/report/`, { headers: authHeaders, cache: "no-store" });
    if (res.ok) setReport(await res.json());
  };

  useEffect(() => {
    if (!token) return;
    (async () => {
      setLoading(true);
      await Promise.all([loadCampaigns(), loadTemplates(), loadSegments(), loadContacts("", "all"), loadReport()]);
      setLoading(false);
    })();
    setTestEmail(session?.user?.email || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (tab === "contacts" && token) {
      const t = setTimeout(() => loadContacts(contactSearch, sourceFilter), 300);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contactSearch, sourceFilter]);

  const openNewCampaign = async () => {
    setEditingId(null);
    setForm({
      name: "", event: "", channel: "EMAIL", segment: "ALL",
      segment_event: "", segment_tier: "", subject: "", body: "", scheduled_for: "",
    });
    setComposerOpen(true);
    await loadSegments();
  };

  const openEditCampaign = async (c: Campaign) => {
    setEditingId(c.id);
    setForm({
      name: c.name,
      event: c.event ? String(c.event) : "",
      channel: c.channel,
      segment: c.segment,
      segment_event: c.segment_event ? String(c.segment_event) : "",
      segment_tier: c.segment_tier ? String(c.segment_tier) : "",
      subject: c.subject,
      body: c.body,
      scheduled_for: c.scheduled_for ? new Date(c.scheduled_for).toISOString().slice(0, 16) : "",
    });
    setComposerOpen(true);
    await loadSegments(c.segment_event ? String(c.segment_event) : undefined, c.segment_tier ? String(c.segment_tier) : undefined);
  };

  const submitCampaign = async (sendNow: boolean) => {
    if (!token || busy) return;
    setBusy(true);
    try {
      const payload = {
        name: form.name,
        event: form.event ? Number(form.event) : null,
        channel: form.channel,
        segment: form.segment,
        segment_event: form.segment_event ? Number(form.segment_event) : null,
        segment_tier: form.segment_tier ? Number(form.segment_tier) : null,
        subject: form.subject,
        body: form.body,
        scheduled_for: form.scheduled_for || null,
        send_now: sendNow,
      };
      const url = editingId
        ? `${API_URL}/organizer/marketing/campaigns/${editingId}/`
        : `${API_URL}/organizer/marketing/campaigns/`;
      const res = await fetch(url, {
        method: editingId ? "PATCH" : "POST",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save the campaign");
      if (sendNow && data.error) {
        toast.error(data.error);
      } else if (sendNow) {
        toast.success(`Campaign sent to ${data.delivered_count || 0} contacts`);
      } else {
        toast.success(editingId ? "Campaign updated" : "Campaign saved");
      }
      if (sendNow && data.error) {
        setComposerOpen(false);
        await Promise.all([loadCampaigns(), loadReport()]);
        return;
      }
      setComposerOpen(false);
      await Promise.all([loadCampaigns(), loadReport()]);
    } catch (err: any) {
      toast.error(err?.message || "Could not save the campaign");
    } finally {
      setBusy(false);
    }
  };

  const campaignAction = async (c: Campaign, action: string) => {
    if (!token) return;
    if (action === "delete" && !confirm("Delete this campaign?")) return;
    if (action === "send") {
      const seg = segments.find((s) => s.key === c.segment);
      const label = seg ? `${seg.count} contacts` : "the selected audience";
      if (!confirm(`Send "${c.name}" to ${label} now?`)) return;
    }
    setBusy(true);
    try {
      const res = action === "delete"
        ? await fetch(`${API_URL}/organizer/marketing/campaigns/${c.id}/`, { method: "DELETE", headers: authHeaders })
        : await fetch(`${API_URL}/organizer/marketing/campaigns/${c.id}/`, {
            method: "POST",
            headers: { ...authHeaders, "Content-Type": "application/json" },
            body: JSON.stringify({ action }),
          });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Could not ${action} the campaign`);
      toast.success(action === "delete" ? "Campaign deleted" : `Campaign ${action === "send" ? "sent" : action + "d"}`);
      await Promise.all([loadCampaigns(), loadReport()]);
    } catch (err: any) {
      toast.error(err?.message || `Could not ${action} the campaign`);
      await loadCampaigns();
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    if (!token || !editingId) return;
    if (!testEmail.trim()) { toast.error("Enter a test email address"); return; }
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/organizer/marketing/campaigns/${editingId}/`, {
        method: "POST",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test", email: testEmail.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not send the test email");
      toast.success("Test email sent");
    } catch (err: any) {
      toast.error(err?.message || "Could not send the test email");
    } finally {
      setBusy(false);
    }
  };

  const addContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/organizer/marketing/contacts/`, {
        method: "POST",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify(newContact),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not add the contact");
      toast.success("Contact saved");
      setNewContact({ email: "", name: "", phone: "", city: "", whatsapp_opt_in: false });
      setAddContactOpen(false);
      await loadContacts();
    } catch (err: any) {
      toast.error(err?.message || "Could not add the contact");
    } finally {
      setBusy(false);
    }
  };

  const exportContacts = async () => {
    if (!token) return;
    const res = await fetch(`${API_URL}/organizer/marketing/contacts/?format=csv`, { headers: authHeaders });
    if (!res.ok) { toast.error("Could not export contacts"); return; }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "circlepass-contacts.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const importContacts = async (file: File) => {
    if (!token) return;
    setBusy(true);
    try {
      const csv = await file.text();
      const res = await fetch(`${API_URL}/organizer/marketing/contacts/import/`, {
        method: "POST",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ csv }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not import that file");
      toast.success(`Imported: ${data.added || 0} new, ${data.updated || 0} updated`);
      await Promise.all([loadContacts(), loadSegments(), loadReport()]);
    } catch (err: any) {
      toast.error(err?.message || "Could not import that file");
    } finally {
      setBusy(false);
      if (importRef.current) importRef.current.value = "";
    }
  };

  const saveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || busy) return;
    setBusy(true);
    try {
      const url = editingTemplateId
        ? `${API_URL}/organizer/marketing/templates/${editingTemplateId}/`
        : `${API_URL}/organizer/marketing/templates/`;
      const res = await fetch(url, {
        method: editingTemplateId ? "PATCH" : "POST",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify(templateForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save the template");
      toast.success(editingTemplateId ? "Template updated" : "Template created");
      setTemplateOpen(false);
      setEditingTemplateId(null);
      setTemplateForm({ name: "", channel: "EMAIL", subject: "", body: "" });
      await loadTemplates();
    } catch (err: any) {
      toast.error(err?.message || "Could not save the template");
    } finally {
      setBusy(false);
    }
  };

  const deleteTemplate = async (t: Template) => {
    if (!token) return;
    if (!confirm(`Delete template "${t.name}"?`)) return;
    const res = await fetch(`${API_URL}/organizer/marketing/templates/${t.id}/`, {
      method: "DELETE",
      headers: authHeaders,
    });
    if (!res.ok) { toast.error("Could not delete template"); return; }
    toast.success("Template deleted");
    loadTemplates();
  };

  const applyTemplate = (templateId: string) => {
    const t = templates.find((x) => String(x.id) === templateId);
    if (!t) return;
    setForm((prev) => ({
      ...prev,
      channel: t.channel || prev.channel,
      subject: t.subject || prev.subject,
      body: t.body || prev.body,
    }));
  };

  const activeEventForSegments = form.segment_event || form.event;
  const eventTiers = events.find((e) => String(e.id) === activeEventForSegments)?.tiers || [];
  const selectedSegmentCount = segments.find((s) => s.key === form.segment)?.count ?? 0;

  const tabs: { key: Tab; label: string; icon: any }[] = [
    { key: "campaigns", label: "Campaigns", icon: Megaphone },
    { key: "contacts", label: "Contacts", icon: Users },
    { key: "templates", label: "Templates", icon: FileText },
    { key: "reports", label: "Reports", icon: BarChart3 },
  ];

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Marketing</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Reach buyers, interest lists and followers by email, WhatsApp and SMS.
          </p>
        </div>
        {tab === "campaigns" && (
          <button
            type="button"
            onClick={openNewCampaign}
            className="px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> New campaign
          </button>
        )}
        {tab === "templates" && (
          <button
            type="button"
            onClick={() => {
              setEditingTemplateId(null);
              setTemplateForm({ name: "", channel: "EMAIL", subject: "", body: "" });
              setTemplateOpen(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> New template
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-border pb-2">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition ${
              tab === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"
            }`}
          >
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-muted-foreground py-10">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading marketing...
        </div>
      ) : (
        <>
          {/* ── Campaigns ─────────────────────────────────────────────── */}
          {tab === "campaigns" && (
            <div className="space-y-4">
              {composerOpen && (
                <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-bold text-foreground">{editingId ? "Edit campaign" : "New campaign"}</h2>
                    <button type="button" onClick={() => setComposerOpen(false)} className="text-muted-foreground hover:text-foreground">
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Campaign name</label>
                      <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Early bird push" className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Event (optional)</label>
                      <select value={form.event} onChange={(e) => setForm({ ...form, event: e.target.value })} className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none">
                        <option value="">No specific event</option>
                        {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Channel</label>
                      <select value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })} className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none">
                        <option value="EMAIL">Email</option>
                        <option value="WHATSAPP">WhatsApp</option>
                        <option value="SMS">SMS</option>
                      </select>
                      {form.channel !== "EMAIL" && (
                        <p className="text-[11px] text-amber-600 mt-1">
                          {form.channel === "WHATSAPP" ? "WhatsApp" : "SMS"} provider not connected yet. You can draft and schedule now; sending will unlock once connected.
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Audience (saved segment)</label>
                      <select
                        value={form.segment}
                        onChange={async (e) => {
                          const next = e.target.value;
                          setForm({ ...form, segment: next });
                          await loadSegments(activeEventForSegments || undefined, form.segment_tier || undefined);
                        }}
                        className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none"
                      >
                        {segments.map((s) => (
                          <option key={s.key} value={s.key}>{s.label}: {s.count.toLocaleString()}</option>
                        ))}
                      </select>
                    </div>
                    {["EVENT_ATTENDEES", "EVENT_TIER", "EVENT_INTEREST"].includes(form.segment) && (
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Segment event</label>
                        <select
                          value={form.segment_event}
                          onChange={async (e) => {
                            setForm({ ...form, segment_event: e.target.value, segment_tier: "" });
                            await loadSegments(e.target.value || undefined);
                          }}
                          className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none"
                        >
                          <option value="">Choose event</option>
                          {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
                        </select>
                      </div>
                    )}
                    {form.segment === "EVENT_TIER" && (
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Ticket tier</label>
                        <select
                          value={form.segment_tier}
                          onChange={async (e) => {
                            setForm({ ...form, segment_tier: e.target.value });
                            await loadSegments(activeEventForSegments || undefined, e.target.value || undefined);
                          }}
                          className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none"
                        >
                          <option value="">Choose tier</option>
                          {eventTiers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Use a template</label>
                      <select defaultValue="" onChange={(e) => { applyTemplate(e.target.value); e.currentTarget.value = ""; }} className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none">
                        <option value="">Choose a template</option>
                        {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    </div>
                    {form.channel === "EMAIL" && (
                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Subject</label>
                        <input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Tickets are live for {{event}}" className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
                      </div>
                    )}
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Message</label>
                      <textarea rows={6} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Hello {{first_name}}, ..." className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
                      <p className="text-[11px] text-muted-foreground mt-1">
                        Placeholders: {"{{first_name}}"}, {"{{event}}"}, {"{{organizer}}"}. An unsubscribe link is added automatically.
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Schedule (optional)</label>
                      <input type="datetime-local" value={form.scheduled_for} onChange={(e) => setForm({ ...form, scheduled_for: e.target.value })} className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
                    </div>
                    <div className="flex items-end">
                      <p className="text-sm text-muted-foreground">
                        Live audience: <span className="font-bold text-foreground">{selectedSegmentCount.toLocaleString()}</span> contacts
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
                    <button type="button" disabled={busy} onClick={() => submitCampaign(false)} className="px-4 py-2.5 rounded-lg border border-border text-sm font-bold hover:bg-secondary disabled:opacity-60">
                      {form.scheduled_for ? "Schedule campaign" : "Save draft"}
                    </button>
                    <button type="button" disabled={busy || form.channel !== "EMAIL"} onClick={() => submitCampaign(true)} className="px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 disabled:opacity-60 flex items-center gap-2">
                      <Send className="w-4 h-4" /> Send now
                    </button>
                    {editingId && (
                      <>
                        <div className="flex items-center gap-2 ml-auto">
                          <input value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="test@email.com" className="border border-border rounded-lg p-2 text-sm bg-background outline-none w-44" />
                          <button type="button" disabled={busy} onClick={sendTest} className="px-3 py-2 rounded-lg border border-border text-sm font-bold hover:bg-secondary disabled:opacity-60 flex items-center gap-1.5">
                            <Eye className="w-4 h-4" /> Send test
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-secondary/50 text-left text-xs uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Campaign</th>
                        <th className="px-4 py-3">Audience</th>
                        <th className="px-4 py-3">Channel</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Recipients</th>
                        <th className="px-4 py-3"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {campaigns.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                            No campaigns yet. Click &ldquo;New campaign&rdquo; to reach your contacts.
                          </td>
                        </tr>
                      ) : campaigns.map((c) => (
                        <tr key={c.id} className="border-t border-border align-top">
                          <td className="px-4 py-3">
                            <p className="font-bold text-foreground">{c.name}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {c.sent_at ? `Sent ${fmtDate(c.sent_at)}` : c.scheduled_for ? `Scheduled ${fmtDate(c.scheduled_for)}` : `Created ${fmtDate(c.created_at)}`}
                            </p>
                            {c.error_message && <p className="text-xs text-red-600 mt-1 max-w-md">{c.error_message}</p>}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">{c.segment_label}</td>
                          <td className="px-4 py-3 text-muted-foreground">{c.channel}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex px-2 py-1 rounded-full text-[11px] font-bold ${STATUS_STYLES[c.status] || "bg-muted text-muted-foreground"}`}>
                              {c.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {c.status === "SENT" ? `${c.delivered_count}/${c.recipients_count}` : c.recipients_count || "—"}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              {["DRAFT", "SCHEDULED", "PAUSED", "FAILED", "CANCELLED"].includes(c.status) && (
                                <button type="button" disabled={busy} onClick={() => campaignAction(c, "send")} title="Send now" className="p-2 rounded-lg hover:bg-secondary text-primary">
                                  <Send className="w-4 h-4" />
                                </button>
                              )}
                              {c.status === "SCHEDULED" && (
                                <button type="button" disabled={busy} onClick={() => campaignAction(c, "pause")} title="Pause" className="p-2 rounded-lg hover:bg-secondary text-muted-foreground">
                                  <Pause className="w-4 h-4" />
                                </button>
                              )}
                              {c.status === "PAUSED" && (
                                <button type="button" disabled={busy} onClick={() => campaignAction(c, "resume")} title="Resume" className="p-2 rounded-lg hover:bg-secondary text-muted-foreground">
                                  <Play className="w-4 h-4" />
                                </button>
                              )}
                              {!["SENDING", "SENT"].includes(c.status) && (
                                <>
                                  <button type="button" onClick={() => openEditCampaign(c)} title="Edit" className="p-2 rounded-lg hover:bg-secondary text-muted-foreground">
                                    <FileText className="w-4 h-4" />
                                  </button>
                                  <button type="button" disabled={busy} onClick={() => campaignAction(c, "delete")} title="Delete" className="p-2 rounded-lg hover:bg-secondary text-destructive">
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ── Contacts ──────────────────────────────────────────────── */}
          {tab === "contacts" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {[
                  { key: "all", label: "All contacts" },
                  { key: "buyer", label: "Buyers" },
                  { key: "interest", label: "Interest list" },
                  { key: "follower", label: "Followers" },
                  { key: "contact", label: "Added/Imported" },
                ].map((item) => (
                  <div key={item.key} className="rounded-xl border border-border bg-card p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{item.label}</p>
                    <p className="text-2xl font-black text-foreground mt-1">{(contactCounts[item.key] || 0).toLocaleString()}</p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input value={contactSearch} onChange={(e) => setContactSearch(e.target.value)} placeholder="Search name, email, phone or city" className="w-full pl-9 pr-3 py-2 rounded-lg border border-border bg-background text-sm outline-none" />
                </div>
                <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-border bg-background text-sm outline-none">
                  <option value="all">All sources</option>
                  <option value="buyer">Buyers</option>
                  <option value="interest">Interest list</option>
                  <option value="follower">Followers</option>
                  <option value="contact">Added / Imported</option>
                </select>
                <button type="button" onClick={() => setAddContactOpen((v) => !v)} className="px-3 py-2 rounded-lg border border-border text-sm font-bold hover:bg-secondary flex items-center gap-1.5">
                  <Plus className="w-4 h-4" /> Add
                </button>
                <button type="button" onClick={() => importRef.current?.click()} disabled={busy} className="px-3 py-2 rounded-lg border border-border text-sm font-bold hover:bg-secondary flex items-center gap-1.5">
                  <Upload className="w-4 h-4" /> Import CSV
                </button>
                <input ref={importRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importContacts(f); }} />
                <button type="button" onClick={exportContacts} className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 flex items-center gap-1.5">
                  <Download className="w-4 h-4" /> Export CSV
                </button>
              </div>

              {addContactOpen && (
                <form onSubmit={addContact} className="rounded-xl border border-border bg-card p-4 grid grid-cols-1 md:grid-cols-5 gap-3">
                  <input required type="email" placeholder="Email" value={newContact.email} onChange={(e) => setNewContact({ ...newContact, email: e.target.value })} className="border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
                  <input type="text" placeholder="Name" value={newContact.name} onChange={(e) => setNewContact({ ...newContact, name: e.target.value })} className="border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
                  <input type="tel" placeholder="Phone" value={newContact.phone} onChange={(e) => setNewContact({ ...newContact, phone: e.target.value })} className="border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
                  <input type="text" placeholder="City" value={newContact.city} onChange={(e) => setNewContact({ ...newContact, city: e.target.value })} className="border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
                  <button type="submit" disabled={busy} className="px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold disabled:opacity-60">
                    {busy ? "Saving..." : "Save contact"}
                  </button>
                  <label className="md:col-span-5 flex items-center gap-2 text-xs text-muted-foreground">
                    <input type="checkbox" checked={newContact.whatsapp_opt_in} onChange={(e) => setNewContact({ ...newContact, whatsapp_opt_in: e.target.checked })} />
                    This contact agreed to receive WhatsApp promotions
                  </label>
                </form>
              )}

              <div className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-secondary/50 text-left text-xs uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Name</th>
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3">Phone</th>
                        <th className="px-4 py-3">Sources</th>
                        <th className="px-4 py-3">Joined</th>
                      </tr>
                    </thead>
                    <tbody>
                      {contacts.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">No contacts found.</td>
                        </tr>
                      ) : contacts.map((c) => (
                        <tr key={c.email} className="border-t border-border">
                          <td className="px-4 py-3 text-foreground">{c.name || "—"}</td>
                          <td className="px-4 py-3 text-foreground">
                            {c.email}
                            {!c.email_opt_in && <span className="ml-2 text-[10px] font-bold text-red-600 uppercase">Unsubscribed</span>}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">{c.phone || "—"}</td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1">
                              {c.sources.map((s) => (
                                <span key={s} className="px-2 py-0.5 rounded-full bg-secondary text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{s}</span>
                              ))}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{fmtDate(c.created_at).split(",")[0]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ── Templates ─────────────────────────────────────────────── */}
          {tab === "templates" && (
            <div className="space-y-4">
              {templateOpen && (
                <form onSubmit={saveTemplate} className="rounded-2xl border border-border bg-card p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-bold text-foreground">{editingTemplateId ? "Edit template" : "New template"}</h2>
                    <button type="button" onClick={() => { setTemplateOpen(false); setEditingTemplateId(null); }} className="text-muted-foreground hover:text-foreground">
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Template name</label>
                      <input required value={templateForm.name} onChange={(e) => setTemplateForm({ ...templateForm, name: e.target.value })} className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Channel</label>
                      <select value={templateForm.channel} onChange={(e) => setTemplateForm({ ...templateForm, channel: e.target.value })} className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none">
                        <option value="EMAIL">Email</option>
                        <option value="WHATSAPP">WhatsApp</option>
                        <option value="SMS">SMS</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Subject</label>
                      <input value={templateForm.subject} onChange={(e) => setTemplateForm({ ...templateForm, subject: e.target.value })} className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Message</label>
                      <textarea required rows={5} value={templateForm.body} onChange={(e) => setTemplateForm({ ...templateForm, body: e.target.value })} className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
                    </div>
                  </div>
                  <button type="submit" disabled={busy} className="px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold disabled:opacity-60">
                    {busy ? "Saving..." : "Save template"}
                  </button>
                </form>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {templates.map((t) => (
                  <div key={t.id} className="rounded-xl border border-border bg-card p-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-bold text-foreground">{t.name}</p>
                        <p className="text-xs text-muted-foreground">{t.channel} &middot; updated {fmtDate(t.updated_at)}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => { setEditingTemplateId(t.id); setTemplateForm({ name: t.name, channel: t.channel, subject: t.subject, body: t.body }); setTemplateOpen(true); }} className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground" title="Edit">
                          <FileText className="w-4 h-4" />
                        </button>
                        <button type="button" onClick={() => deleteTemplate(t)} className="p-1.5 rounded-lg hover:bg-secondary text-destructive" title="Delete">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {t.subject && <p className="text-sm font-semibold text-foreground">{t.subject}</p>}
                    <p className="text-sm text-muted-foreground whitespace-pre-line line-clamp-4">{t.body}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Reports ───────────────────────────────────────────────── */}
          {tab === "reports" && report && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button type="button" onClick={loadReport} className="px-3 py-2 rounded-lg border border-border text-sm font-bold hover:bg-secondary flex items-center gap-1.5">
                  <RefreshCw className="w-4 h-4" /> Refresh
                </button>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {[
                  { label: "Campaigns", value: report.totals.campaigns },
                  { label: "Sent", value: report.totals.sent_campaigns },
                  { label: "Recipients", value: report.totals.recipients },
                  { label: "Delivered", value: report.totals.delivered },
                  { label: "Visits", value: report.totals.visits },
                ].map((item) => (
                  <div key={item.label} className="rounded-xl border border-border bg-card p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{item.label}</p>
                    <p className="text-2xl font-black text-foreground mt-1">{(item.value || 0).toLocaleString()}</p>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-border bg-card p-4">
                <p className="font-bold text-foreground mb-3">Contact sources</p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                  {Object.entries(report.source_counts || {}).map(([key, value]) => (
                    <div key={key} className="flex items-center justify-between rounded-lg bg-secondary/50 px-3 py-2">
                      <span className="capitalize text-muted-foreground">{key}</span>
                      <span className="font-bold text-foreground">{Number(value).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-secondary/50 text-left text-xs uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Campaign</th>
                        <th className="px-4 py-3">Channel</th>
                        <th className="px-4 py-3">Recipients</th>
                        <th className="px-4 py-3">Delivered</th>
                        <th className="px-4 py-3">Failed</th>
                        <th className="px-4 py-3">Visits</th>
                        <th className="px-4 py-3">Sent</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(report.campaigns || []).map((c: Campaign) => (
                        <tr key={c.id} className="border-t border-border">
                          <td className="px-4 py-3 font-semibold text-foreground">{c.name}</td>
                          <td className="px-4 py-3 text-muted-foreground">{c.channel}</td>
                          <td className="px-4 py-3 text-muted-foreground">{c.recipients_count}</td>
                          <td className="px-4 py-3 text-muted-foreground">{c.delivered_count}</td>
                          <td className="px-4 py-3 text-muted-foreground">{c.failed_count}</td>
                          <td className="px-4 py-3 text-muted-foreground">{c.visits_count}</td>
                          <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{fmtDate(c.sent_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
