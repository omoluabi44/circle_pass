"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { toast } from "react-hot-toast";
import {
  Users, Search, Plus, Download, Upload, Mail, Trash2, Loader2,
  TrendingUp, MapPin, HelpCircle, Rocket,
} from "lucide-react";
import { API_URL } from "@/lib/api/config";
import { formatLagosDate } from "@/lib/time";

type Signup = {
  id: number;
  name: string;
  email: string;
  phone: string;
  city: string;
  answers: { question: string; answer: string }[];
  source: string;
  created_at: string;
};

type Report = {
  event: {
    id: number;
    title: string;
    slug: string;
    interest_list_enabled: boolean;
    pre_sale_mode: string;
    pre_sale_discount_percent: number;
    pre_sale_discount_hours: number;
    pre_sale_opened_at: string | null;
    pre_sale_discount_code: string;
  };
  signups: Signup[];
  total: number;
  converted: number;
  conversion_rate: number;
  signups_over_time: { date: string; count: number }[];
  top_cities: { city: string; count: number }[];
  question_answers: { question: string; answers: { answer: string; count: number }[] }[];
};

export default function InterestListPage() {
  const params = useParams();
  const eventId = params?.id as string;
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;

  const [data, setData] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [newSignup, setNewSignup] = useState({ email: "", name: "", phone: "", city: "" });
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailForm, setEmailForm] = useState({ subject: "", message: "", exclude_buyers: false, include_discount: true });
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = async (searchTerm = "") => {
    if (!token || !eventId) return;
    try {
      const res = await fetch(
        `${API_URL}/organizer/events/${eventId}/interest-list/${searchTerm ? `?search=${encodeURIComponent(searchTerm)}` : ""}`,
        { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not load the interest list");
      setData(json);
    } catch (err: any) {
      toast.error(err?.message || "Could not load the interest list");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, eventId]);

  useEffect(() => {
    const t = setTimeout(() => load(search), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const event = data?.event;

  const addSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/organizer/events/${eventId}/interest-list/`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(newSignup),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not add this person");
      toast.success("Added to the interest list");
      setNewSignup({ email: "", name: "", phone: "", city: "" });
      setAddOpen(false);
      load(search);
    } catch (err: any) {
      toast.error(err?.message || "Could not add this person");
    } finally {
      setBusy(false);
    }
  };

  const removeSignup = async (id: number) => {
    if (!token) return;
    if (!confirm("Remove this person from the interest list?")) return;
    try {
      const res = await fetch(`${API_URL}/organizer/events/${eventId}/interest-list/${id}/`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Could not remove this person");
      setData((prev) => prev ? { ...prev, signups: prev.signups.filter((s) => s.id !== id), total: Math.max(0, prev.total - 1) } : prev);
      toast.success("Removed");
    } catch (err: any) {
      toast.error(err?.message || "Could not remove this person");
    }
  };

  const exportCsv = async () => {
    if (!token) return;
    const res = await fetch(`${API_URL}/organizer/events/${eventId}/interest-list/export/`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      toast.error("Could not export the list");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `interest-list-${event?.slug || eventId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importCsv = async (file: File) => {
    if (!token) return;
    setBusy(true);
    try {
      const csv = await file.text();
      const res = await fetch(`${API_URL}/organizer/events/${eventId}/interest-list/import/`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ csv }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not import that file");
      toast.success(`Imported: ${json.added || 0} new, ${json.updated || 0} updated`);
      load(search);
    } catch (err: any) {
      toast.error(err?.message || "Could not import that file");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const sendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/organizer/events/${eventId}/interest-list/email/`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(emailForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not send the email");
      toast.success(`Email sent to ${json.sent || 0} ${json.sent === 1 ? "person" : "people"}`);
      setEmailOpen(false);
      setEmailForm({ subject: "", message: "", exclude_buyers: false, include_discount: true });
    } catch (err: any) {
      toast.error(err?.message || "Could not send the email");
    } finally {
      setBusy(false);
    }
  };

  const openSales = async () => {
    if (!token) return;
    const autoSend = event?.pre_sale_mode === "AUTOMATIC";
    const msg = autoSend
      ? "Close the interest list and email everyone that tickets are open?"
      : "Close the interest list now? (Manual mode: you send the email yourself.)";
    if (!confirm(msg)) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/organizer/events/${eventId}/interest-list/open-sales/`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not open sales");
      toast.success(
        autoSend
          ? `Sales opened. Email sent to ${json.sent || 0} ${json.sent === 1 ? "person" : "people"}.`
          : "Interest list closed. You can now share the ticket link or send the email below."
      );
      load(search);
    } catch (err: any) {
      toast.error(err?.message || "Could not open sales");
    } finally {
      setBusy(false);
    }
  };

  const maxOverTime = useMemo(() => {
    return Math.max(1, ...(data?.signups_over_time || []).map((d) => d.count));
  }, [data]);

  if (loading) {
    return (
      <div className="p-6 flex items-center gap-2 text-muted-foreground">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading interest list...
      </div>
    );
  }

  if (!data) {
    return <div className="p-6 text-sm text-muted-foreground">Could not load the interest list.</div>;
  }

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Interest list</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {event?.title} &middot; {event?.interest_list_enabled ? "Accepting sign-ups" : "Closed"}
            {event?.pre_sale_discount_code ? ` · Discount code ${event.pre_sale_discount_code}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/organizer/events/${eventId}/edit`}
            className="px-3 py-2 rounded-lg border border-border text-sm font-bold text-foreground hover:bg-secondary"
          >
            Form settings
          </Link>
          {event?.interest_list_enabled && (
            <button
              type="button"
              onClick={openSales}
              disabled={busy}
              className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 disabled:opacity-60 flex items-center gap-2"
            >
              <Rocket className="w-4 h-4" /> Open sales
            </button>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> Sign-ups</p>
          <p className="text-2xl font-black text-foreground mt-1">{data.total}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Bought tickets</p>
          <p className="text-2xl font-black text-foreground mt-1">{data.converted}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><TrendingUp className="w-3.5 h-3.5" /> Conversion</p>
          <p className="text-2xl font-black text-foreground mt-1">{data.conversion_rate}%</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Pre-sale discount</p>
          <p className="text-2xl font-black text-foreground mt-1">{event?.pre_sale_discount_percent || 0}%</p>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, phone or city"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-border bg-background text-sm outline-none"
          />
        </div>
        <button type="button" onClick={() => setAddOpen((v) => !v)} className="px-3 py-2 rounded-lg border border-border text-sm font-bold hover:bg-secondary flex items-center gap-1.5">
          <Plus className="w-4 h-4" /> Add
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="px-3 py-2 rounded-lg border border-border text-sm font-bold hover:bg-secondary flex items-center gap-1.5">
          <Upload className="w-4 h-4" /> Import CSV
        </button>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv(f); }} />
        <button type="button" onClick={exportCsv} className="px-3 py-2 rounded-lg border border-border text-sm font-bold hover:bg-secondary flex items-center gap-1.5">
          <Download className="w-4 h-4" /> Export CSV
        </button>
        <button type="button" onClick={() => setEmailOpen(true)} className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 flex items-center gap-1.5">
          <Mail className="w-4 h-4" /> Email all
        </button>
      </div>

      {addOpen && (
        <form onSubmit={addSignup} className="rounded-xl border border-border bg-card p-4 grid grid-cols-1 md:grid-cols-5 gap-3">
          <input required type="email" placeholder="Email" value={newSignup.email} onChange={(e) => setNewSignup({ ...newSignup, email: e.target.value })} className="border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
          <input type="text" placeholder="Name" value={newSignup.name} onChange={(e) => setNewSignup({ ...newSignup, name: e.target.value })} className="border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
          <input type="tel" placeholder="Phone" value={newSignup.phone} onChange={(e) => setNewSignup({ ...newSignup, phone: e.target.value })} className="border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
          <input type="text" placeholder="City" value={newSignup.city} onChange={(e) => setNewSignup({ ...newSignup, city: e.target.value })} className="border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
          <button type="submit" disabled={busy} className="px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold disabled:opacity-60">
            {busy ? "Adding..." : "Add to list"}
          </button>
        </form>
      )}

      {emailOpen && (
        <form onSubmit={sendEmail} className="rounded-xl border border-border bg-card p-4 space-y-3">
          <p className="font-bold text-foreground">Email everyone on the list</p>
          <input required type="text" placeholder="Subject" value={emailForm.subject} onChange={(e) => setEmailForm({ ...emailForm, subject: e.target.value })} className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
          <textarea required rows={4} placeholder="Message" value={emailForm.message} onChange={(e) => setEmailForm({ ...emailForm, message: e.target.value })} className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none" />
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={emailForm.exclude_buyers} onChange={(e) => setEmailForm({ ...emailForm, exclude_buyers: e.target.checked })} />
              Email all except buyers ({data.total - data.converted})
            </label>
            {(event?.pre_sale_discount_percent || 0) > 0 && (
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={emailForm.include_discount} onChange={(e) => setEmailForm({ ...emailForm, include_discount: e.target.checked })} />
                Include {event?.pre_sale_discount_percent}% discount code
              </label>
            )}
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold disabled:opacity-60">
              {busy ? "Sending..." : "Send email"}
            </button>
            <button type="button" onClick={() => setEmailOpen(false)} className="px-4 py-2.5 rounded-lg border border-border text-sm font-bold">Cancel</button>
          </div>
        </form>
      )}

      {/* Signups table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">City</th>
                <th className="px-4 py-3">Joined</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {data.signups.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    No sign-ups yet. Turn on the interest list in the event form to start collecting names.
                  </td>
                </tr>
              ) : data.signups.map((s) => (
                <tr key={s.id} className="border-t border-border">
                  <td className="px-4 py-3 text-foreground">{s.name || "—"}</td>
                  <td className="px-4 py-3 text-foreground">{s.email}</td>
                  <td className="px-4 py-3 text-muted-foreground">{s.phone || "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">{s.city || "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{formatLagosDate(s.created_at)}</td>
                  <td className="px-4 py-3 text-right">
                    <button type="button" onClick={() => removeSignup(s.id)} className="text-muted-foreground hover:text-destructive" aria-label="Remove">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Report */}
      {(data.signups_over_time.length > 0 || data.top_cities.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="font-bold text-foreground mb-3 flex items-center gap-2"><TrendingUp className="w-4 h-4 text-primary" /> Sign-ups over time</p>
            <div className="flex items-end gap-1 h-32">
              {data.signups_over_time.slice(-30).map((d) => (
                <div key={d.date} className="flex-1 flex flex-col items-center justify-end h-full" title={`${d.date}: ${d.count}`}>
                  <div className="w-full bg-primary/80 rounded-t" style={{ height: `${Math.max(4, (d.count / maxOverTime) * 100)}%` }} />
                </div>
              ))}
            </div>
            <div className="flex justify-between text-[10px] text-muted-foreground mt-2">
              <span>{data.signups_over_time[0]?.date}</span>
              <span>{data.signups_over_time[data.signups_over_time.length - 1]?.date}</span>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 space-y-4">
            <div>
              <p className="font-bold text-foreground mb-3 flex items-center gap-2"><MapPin className="w-4 h-4 text-primary" /> Top cities</p>
              {data.top_cities.length === 0 ? (
                <p className="text-sm text-muted-foreground">No city data collected.</p>
              ) : (
                <div className="space-y-1.5">
                  {data.top_cities.map((c) => (
                    <div key={c.city} className="flex items-center justify-between text-sm">
                      <span className="text-foreground">{c.city}</span>
                      <span className="font-bold text-muted-foreground">{c.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {data.question_answers.map((qa, idx) => (
              <div key={`${qa.question}-${idx}`}>
                <p className="font-bold text-foreground mb-2 flex items-center gap-2"><HelpCircle className="w-4 h-4 text-primary" /> {qa.question}</p>
                <div className="space-y-1.5">
                  {qa.answers.map((a, i) => (
                    <div key={`${a.answer}-${i}`} className="flex items-center justify-between text-sm">
                      <span className="text-foreground">{a.answer}</span>
                      <span className="font-bold text-muted-foreground">{a.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
