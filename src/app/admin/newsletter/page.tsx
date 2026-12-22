"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Mail, Download, Search, Loader2, Send, Eye, Users, CheckCircle2,
  AlertCircle, RefreshCw, History,
} from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatLagosDateTime } from "@/lib/time";

type Subscriber = {
  id: number;
  email: string;
  subscribed_at: string;
  source_page: string;
  is_active: boolean;
  unsubscribed_at?: string | null;
};

type Campaign = {
  id: number;
  subject: string;
  status: string;
  recipients_count: number;
  sent_count: number;
  failed_count: number;
  sent_at?: string | null;
  created_at: string;
};

export default function AdminNewsletterPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;

  const [tab, setTab] = useState<"subscribers" | "compose">("subscribers");
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [count, setCount] = useState(0);
  const [activeCount, setActiveCount] = useState(0);
  const [unsubCount, setUnsubCount] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const [subject, setSubject] = useState("");
  const [bannerUrl, setBannerUrl] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [buttonText, setButtonText] = useState("");
  const [buttonUrl, setButtonUrl] = useState("");
  const [sending, setSending] = useState<"" | "test" | "send" | "preview">("");
  const [composeMessage, setComposeMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [previewHtml, setPreviewHtml] = useState("");
  const [bannerUploading, setBannerUploading] = useState(false);

  const loadSubscribers = useCallback(async () => {
    if (!token) return;
    try {
      setLoading(true);
      setError("");
      const url = new URL(`${API_URL}/admin/newsletter/subscribers/`);
      if (search.trim()) url.searchParams.set("search", search.trim());
      if (statusFilter) url.searchParams.set("status", statusFilter);
      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed to load newsletter subscribers");
      const data = await res.json();
      setSubscribers(data.results || []);
      setCount(data.count || 0);
      setActiveCount(data.active_count || 0);
      setUnsubCount(data.unsubscribed_count || 0);
    } catch (e: any) {
      setError(e.message || "Failed to load subscribers");
    } finally {
      setLoading(false);
    }
  }, [token, search, statusFilter]);

  const loadCampaigns = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/admin/newsletter/campaigns/`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setCampaigns(Array.isArray(data) ? data : []);
      }
    } catch {}
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const timer = setTimeout(() => loadSubscribers(), 250);
    return () => clearTimeout(timer);
  }, [token, loadSubscribers]);

  useEffect(() => {
    loadCampaigns();
  }, [loadCampaigns]);

  const exportCsv = async () => {
    if (!token || exporting) return;
    setExporting(true);
    try {
      const url = new URL(`${API_URL}/admin/newsletter/subscribers/`);
      url.searchParams.set("export", "csv");
      if (search.trim()) url.searchParams.set("search", search.trim());
      if (statusFilter) url.searchParams.set("status", statusFilter);
      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Could not download CSV");
      const blob = await res.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `circlepass-newsletter-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (e: any) {
      setError(e.message || "Could not download CSV");
    } finally {
      setExporting(false);
    }
  };

  const exportWhatsApp = async () => {
    if (!token || exporting) return;
    setExporting(true);
    try {
      const res = await fetch(`${API_URL}/admin/whatsapp-export/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Could not download WhatsApp CSV");
      const blob = await res.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `circlepass-attendee-whatsapp-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (e: any) {
      setError(e.message || "Could not download WhatsApp CSV");
    } finally {
      setExporting(false);
    }
  };

  const uploadBanner = async (file: File) => {
    if (!token) return;
    setBannerUploading(true);
    setComposeMessage(null);
    try {
      const presignRes = await fetch(`${API_URL}/upload/presigned-url/`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name, content_type: file.type, folder: "newsletter" }),
      });
      if (!presignRes.ok) throw new Error("Could not start upload.");
      const { upload_url, public_url } = await presignRes.json();
      const uploadRes = await fetch(upload_url, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
      if (!uploadRes.ok) throw new Error("Banner upload failed.");
      setBannerUrl(public_url);
      setComposeMessage({ ok: true, text: "Banner uploaded. Preview it before sending." });
    } catch (err: any) {
      setComposeMessage({ ok: false, text: err?.message || "Banner upload failed." });
    } finally {
      setBannerUploading(false);
    }
  };

  const composePayload = (mode: "preview" | "test" | "send") => ({
    subject: subject.trim(),
    banner_url: bannerUrl.trim(),
    body_text: bodyText.trim(),
    button_text: buttonText.trim(),
    button_url: buttonUrl.trim(),
    mode,
  });

  const sendCampaign = async (mode: "preview" | "test" | "send") => {
    if (!token || sending) return;
    if (!subject.trim() || !bodyText.trim()) {
      setComposeMessage({ ok: false, text: "Subject and message text are required." });
      return;
    }
    if (mode === "send") {
      const ok = window.confirm(
        `Send this newsletter to ${activeCount} active subscriber${activeCount === 1 ? "" : "s"}? This cannot be undone.`
      );
      if (!ok) return;
    }
    setSending(mode);
    setComposeMessage(null);
    try {
      const res = await fetch(`${API_URL}/admin/newsletter/campaigns/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(composePayload(mode)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setComposeMessage({ ok: false, text: data.detail || "Something went wrong." });
        return;
      }
      if (mode === "preview") {
        setPreviewHtml(data.html || "");
        setComposeMessage({ ok: true, text: "Preview refreshed." });
      } else if (mode === "test") {
        setComposeMessage({ ok: true, text: data.detail || "Test email sent." });
      } else {
        setComposeMessage({ ok: true, text: data.detail || "Newsletter sent." });
        loadCampaigns();
      }
    } catch {
      setComposeMessage({ ok: false, text: "Can't reach CirclePass right now. Check your connection." });
    } finally {
      setSending("");
    }
  };

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-6">
      <header>
        <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2.5">
          <Mail className="w-7 h-7 text-primary" /> Newsletter
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Subscribers, CSV export, and sending newsletters from info@thecirclepass.com with one-click unsubscribe.
        </p>
      </header>

      <div className="flex gap-2 border-b border-border">
        <button
          onClick={() => setTab("subscribers")}
          className={`px-5 py-2.5 text-sm font-bold border-b-2 transition-all flex items-center gap-2 ${
            tab === "subscribers" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Users className="w-4 h-4" /> Subscribers ({count})
        </button>
        <button
          onClick={() => setTab("compose")}
          className={`px-5 py-2.5 text-sm font-bold border-b-2 transition-all flex items-center gap-2 ${
            tab === "compose" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Send className="w-4 h-4" /> Compose Newsletter
        </button>
      </div>

      {tab === "subscribers" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-card border border-border rounded-2xl p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Subscribers</p>
              <p className="text-3xl font-extrabold text-foreground mt-2">{count}</p>
            </div>
            <div className="bg-card border border-border rounded-2xl p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Active</p>
              <p className="text-3xl font-extrabold text-success mt-2">{activeCount}</p>
            </div>
            <div className="bg-card border border-border rounded-2xl p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Unsubscribed</p>
              <p className="text-3xl font-extrabold text-muted-foreground mt-2">{unsubCount}</p>
            </div>
          </div>

          <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-border flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by email..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-border bg-background text-sm"
              >
                <option value="">All Subscribers</option>
                <option value="active">Active</option>
                <option value="inactive">Unsubscribed</option>
              </select>
              <button
                type="button"
                onClick={exportCsv}
                disabled={exporting}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 disabled:opacity-60"
              >
                {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                Download CSV
              </button>
              <button
                type="button"
                onClick={exportWhatsApp}
                disabled={exporting}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-border text-sm font-bold hover:bg-secondary disabled:opacity-60"
                title="All attendee WhatsApp numbers with promotion consent"
              >
                <Download className="w-4 h-4" />
                WhatsApp CSV
              </button>
              <button
                type="button"
                onClick={() => loadSubscribers()}
                className="p-2 rounded-xl border border-border hover:bg-secondary text-muted-foreground"
                title="Refresh"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>

            {error && (
              <div className="px-4 py-3 bg-destructive/10 text-destructive text-sm border-b border-destructive/20">{error}</div>
            )}

            {loading ? (
              <div className="p-12 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div>
            ) : subscribers.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground text-sm">No subscribers found.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-muted text-muted-foreground font-bold text-xs uppercase tracking-wider">
                    <tr>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Subscribed</th>
                      <th className="px-4 py-3">Signed Up From</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {subscribers.map((sub) => (
                      <tr key={sub.id} className="hover:bg-secondary/40">
                        <td className="px-4 py-3 font-medium text-foreground">{sub.email}</td>
                        <td className="px-4 py-3 text-muted-foreground">{formatLagosDateTime(sub.subscribed_at)}</td>
                        <td className="px-4 py-3 text-muted-foreground max-w-[240px] truncate">{sub.source_page || "-"}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            sub.is_active ? "bg-success/10 text-success" : "bg-secondary text-muted-foreground"
                          }`}>
                            {sub.is_active ? "Active" : "Unsubscribed"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "compose" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-card border border-border rounded-2xl p-6 shadow-sm space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">Subject</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. New events this weekend"
                className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">Banner image (optional)</label>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <label className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border bg-background text-xs font-bold cursor-pointer hover:bg-secondary ${bannerUploading ? "opacity-60" : ""}`}>
                  {bannerUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4 rotate-180" />}
                  {bannerUploading ? "Uploading..." : "Upload image"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={bannerUploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) uploadBanner(file);
                      e.target.value = "";
                    }}
                  />
                </label>
                {bannerUrl && (
                  <button type="button" onClick={() => setBannerUrl("")} className="px-3 py-2 rounded-xl border border-border text-xs font-bold hover:bg-secondary">
                    Remove banner
                  </button>
                )}
                <span className="text-[11px] text-muted-foreground">JPG, PNG or WebP, up to 5MB.</span>
              </div>
              <input
                type="url"
                value={bannerUrl}
                onChange={(e) => setBannerUrl(e.target.value)}
                placeholder="Or paste an image link (https://...)"
                className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">Message text</label>
              <textarea
                rows={9}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                placeholder="Write your newsletter here. Each new line becomes a paragraph."
                className="w-full px-4 py-3 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 resize-y"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">Button text (optional)</label>
                <input
                  type="text"
                  value={buttonText}
                  onChange={(e) => setButtonText(e.target.value)}
                  placeholder="Browse events"
                  className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">Button link (optional)</label>
                <input
                  type="url"
                  value={buttonUrl}
                  onChange={(e) => setButtonUrl(e.target.value)}
                  placeholder="https://thecirclepass.com/events?src=announcement"
                  className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
            </div>

            {composeMessage && (
              <div className={`p-3.5 rounded-xl text-sm flex items-start gap-2 border ${
                composeMessage.ok
                  ? "bg-success/10 text-success border-success/30"
                  : "bg-destructive/10 text-destructive border-destructive/30"
              }`}>
                {composeMessage.ok ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> : <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />}
                <span>{composeMessage.text}</span>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => sendCampaign("preview")}
                disabled={sending !== ""}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border bg-background text-sm font-bold hover:bg-secondary disabled:opacity-60"
              >
                {sending === "preview" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
                Preview
              </button>
              <button
                type="button"
                onClick={() => sendCampaign("test")}
                disabled={sending !== ""}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-primary/30 bg-primary/10 text-primary text-sm font-bold hover:bg-primary/20 disabled:opacity-60"
              >
                {sending === "test" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Send test to myself
              </button>
              <button
                type="button"
                onClick={() => sendCampaign("send")}
                disabled={sending !== "" || activeCount === 0}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 disabled:opacity-60"
              >
                {sending === "send" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Send to {activeCount} subscriber{activeCount === 1 ? "" : "s"}
              </button>
            </div>
          </div>

          <div className="space-y-6">
            <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
              <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                <Eye className="w-4 h-4" /> Preview
              </h2>
              {previewHtml ? (
                <iframe
                  title="Newsletter preview"
                  srcDoc={previewHtml}
                  className="w-full h-[420px] rounded-xl border border-border bg-white"
                  sandbox=""
                />
              ) : subject || bodyText || bannerUrl ? (
                <div className="rounded-xl border border-border overflow-hidden bg-white text-slate-900">
                  {bannerUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={bannerUrl} alt="" className="w-full h-auto" />
                  )}
                  <div className="p-5">
                    <h3 className="text-xl font-bold mb-3">{subject || "Subject"}</h3>
                    {(bodyText || "Your message will appear here.").split("\n").map((line, i) => (
                      line.trim() ? <p key={i} className="text-sm text-slate-600 mb-2 leading-relaxed">{line}</p> : null
                    ))}
                    {buttonText && buttonUrl && (
                      <span className="inline-block mt-3 px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-bold">
                        {buttonText}
                      </span>
                    )}
                    <p className="mt-5 pt-4 border-t border-border text-xs text-slate-500">
                      Unsubscribe link is added automatically to every email.
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Start writing to see a preview.</p>
              )}
            </div>

            <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
              <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                <History className="w-4 h-4" /> Recent Campaigns
              </h2>
              {campaigns.length === 0 ? (
                <p className="text-sm text-muted-foreground">No newsletters sent yet.</p>
              ) : (
                <div className="space-y-2">
                  {campaigns.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground truncate">{c.subject}</p>
                        <p className="text-xs text-muted-foreground">
                          {c.sent_at ? formatLagosDateTime(c.sent_at) : formatLagosDateTime(c.created_at)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          c.status === "SENT" ? "bg-success/10 text-success" : "bg-secondary text-muted-foreground"
                        }`}>
                          {c.status}
                        </span>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {c.sent_count}/{c.recipients_count} sent
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
