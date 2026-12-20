"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, RefreshCw, Save, Trash2, UserPlus } from "lucide-react";
import { toast } from "react-hot-toast";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { fetchWithAuth } from "@/lib/api/fetchWithAuth";
import { formatLagosDateTime } from "@/lib/time";

export function PlatformSettingsManager() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<any>({
    fee_percent: 5,
    max_tickets_per_order: 10,
    support_email: "",
    support_phone_attendee: "",
    support_phone_organiser: "",
    whatsapp_support: "",
    x_url: "",
    instagram_url: "",
    facebook_url: "",
    tiktok_url: "",
    event_tags: [],
  });
  const [tagsText, setTagsText] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");

  const [categories, setCategories] = useState<any[]>([]);
  const [newCategory, setNewCategory] = useState("");

  const [admins, setAdmins] = useState<any[]>([]);
  const [newAdmin, setNewAdmin] = useState({ full_name: "", email: "", password: "", admin_role: "SUPPORT" });

  const loadAll = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [sRes, cRes, aRes] = await Promise.all([
        fetchWithAuth(`${API_URL}/admin/settings/`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
        fetchWithAuth(`${API_URL}/admin/categories/`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
        fetchWithAuth(`${API_URL}/admin/admins/`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
      ]);
      if (sRes.ok) {
        const data = await sRes.json();
        setForm({
          fee_percent: data.fee_percent ?? 5,
          max_tickets_per_order: data.max_tickets_per_order ?? 10,
          support_email: data.support_email || "",
          support_phone_attendee: data.support_phone_attendee || "",
          support_phone_organiser: data.support_phone_organiser || "",
          whatsapp_support: data.whatsapp_support || "",
          x_url: data.x_url || "",
          instagram_url: data.instagram_url || "",
          facebook_url: data.facebook_url || "",
          tiktok_url: data.tiktok_url || "",
          event_tags: Array.isArray(data.event_tags) ? data.event_tags : [],
        });
        setTagsText((Array.isArray(data.event_tags) ? data.event_tags : []).join(", "));
        setUpdatedAt(data.updated_at || "");
      }
      if (cRes.ok) setCategories(await cRes.json());
      if (aRes.ok) {
        const list = await aRes.json();
        setAdmins(Array.isArray(list) ? list : []);
      }
    } catch {
      toast.error("Could not load some admin settings.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [token]);

  const saveSettings = async () => {
    if (!token) return;
    setSaving(true);
    try {
      const payload = {
        ...form,
        fee_percent: Number(form.fee_percent),
        max_tickets_per_order: Number(form.max_tickets_per_order),
        event_tags: tagsText.split(",").map((t) => t.trim()).filter(Boolean),
      };
      const res = await fetchWithAuth(`${API_URL}/admin/settings/`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not save settings.");
      setUpdatedAt(data.updated_at || "");
      toast.success("Platform settings saved.");
    } catch (e: any) {
      toast.error(e?.message || "Could not save settings.");
    } finally {
      setSaving(false);
    }
  };

  const addCategory = async () => {
    if (!token || !newCategory.trim()) return;
    try {
      const res = await fetchWithAuth(`${API_URL}/admin/categories/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: newCategory.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not add category.");
      setCategories((prev) => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)));
      setNewCategory("");
      toast.success("Category added.");
    } catch (e: any) {
      toast.error(e?.message || "Could not add category.");
    }
  };

  const deleteCategory = async (id: number) => {
    if (!token || !confirm("Delete this category? Events in it will become uncategorised.")) return;
    try {
      const res = await fetchWithAuth(`${API_URL}/admin/categories/${id}/`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Could not delete category.");
      setCategories((prev) => prev.filter((c) => c.id !== id));
      toast.success("Category deleted.");
    } catch (e: any) {
      toast.error(e?.message || "Could not delete category.");
    }
  };

  const addAdmin = async () => {
    if (!token) return;
    try {
      const res = await fetchWithAuth(`${API_URL}/admin/admins/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(newAdmin),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not add admin.");
      setNewAdmin({ full_name: "", email: "", password: "", admin_role: "SUPPORT" });
      toast.success("Admin account created.");
      loadAll();
    } catch (e: any) {
      toast.error(e?.message || "Could not add admin.");
    }
  };

  const updateAdmin = async (id: number, patch: Record<string, any>) => {
    if (!token) return;
    try {
      const res = await fetchWithAuth(`${API_URL}/admin/admins/${id}/`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not update admin.");
      setAdmins((prev) => prev.map((a) => (a.id === id ? { ...a, ...data } : a)));
      toast.success("Admin updated.");
    } catch (e: any) {
      toast.error(e?.message || "Could not update admin.");
    }
  };

  const removeAdmin = async (id: number, email: string) => {
    if (!token || !confirm(`Remove admin access for ${email}?`)) return;
    try {
      const res = await fetchWithAuth(`${API_URL}/admin/admins/${id}/`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not remove admin.");
      setAdmins((prev) => prev.filter((a) => a.id !== id));
      toast.success("Admin access removed.");
    } catch (e: any) {
      toast.error(e?.message || "Could not remove admin.");
    }
  };

  if (loading) {
    return <div className="p-8 flex justify-center"><RefreshCw className="w-6 h-6 animate-spin text-primary" /></div>;
  }

  const field = (key: string, label: string, placeholder = "", type = "text") => (
    <div>
      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">{label}</label>
      <input
        type={type}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        placeholder={placeholder}
        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/20"
      />
    </div>
  );

  return (
    <div className="mt-8 space-y-8">
      <section className="rounded-2xl border border-border bg-card p-6 md:p-8 shadow-sm">
        <h2 className="text-xl font-bold text-foreground">Fees, limits &amp; contacts</h2>
        <p className="text-sm text-muted-foreground mt-1 mb-6">These values feed support links, fees and ticket limits without code changes. Every change is logged.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {field("fee_percent", "CirclePass fee (%)", "5", "number")}
          {field("max_tickets_per_order", "Max tickets per order", "10", "number")}
          {field("support_email", "Support email", "info@thecirclepass.com")}
          {field("whatsapp_support", "WhatsApp support number", "2349135512889")}
          {field("support_phone_attendee", "Attendee support phone", "2349135512889")}
          {field("support_phone_organiser", "Organiser support phone", "2348075003645")}
          {field("x_url", "X link", "https://x.com/thecirclepass")}
          {field("instagram_url", "Instagram link", "https://instagram.com/thecircle.pass")}
          {field("facebook_url", "Facebook link", "")}
          {field("tiktok_url", "TikTok link", "https://tiktok.com/@thecirclepass")}
        </div>
        <div className="mt-4">
          <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">Event tags (comma separated)</label>
          <input
            type="text"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder="Afrobeats, Tech, Comedy, Brunch"
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>
        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={saveSettings}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save settings
          </button>
          {updatedAt && <span className="text-xs text-muted-foreground">Last updated {formatLagosDateTime(updatedAt)}</span>}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-6 md:p-8 shadow-sm">
        <h2 className="text-xl font-bold text-foreground mb-1">Categories</h2>
        <p className="text-sm text-muted-foreground mb-5">Add, rename or remove event categories.</p>
        <div className="flex gap-2 mb-4">
          <input
            type="text"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            placeholder="New category name"
            className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none"
          />
          <button type="button" onClick={addCategory} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90">
            <Plus className="w-4 h-4" /> Add
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {categories.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
              <span className="font-medium text-foreground">{c.name}</span>
              <button type="button" onClick={() => deleteCategory(c.id)} className="p-1 text-destructive hover:bg-destructive/10 rounded" title="Delete category">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-6 md:p-8 shadow-sm">
        <h2 className="text-xl font-bold text-foreground mb-1">Admin accounts &amp; access levels</h2>
        <p className="text-sm text-muted-foreground mb-5">Super admins manage everything. Finance handles payouts, refunds and money reports. Support handles users, orders and tickets. Content handles events, featured items and categories.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 mb-5">
          <input type="text" value={newAdmin.full_name} onChange={(e) => setNewAdmin({ ...newAdmin, full_name: e.target.value })} placeholder="Full name" className="rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          <input type="email" value={newAdmin.email} onChange={(e) => setNewAdmin({ ...newAdmin, email: e.target.value })} placeholder="Email" className="rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          <input type="password" value={newAdmin.password} onChange={(e) => setNewAdmin({ ...newAdmin, password: e.target.value })} placeholder="Temp password (8+)" className="rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          <select value={newAdmin.admin_role} onChange={(e) => setNewAdmin({ ...newAdmin, admin_role: e.target.value })} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
            <option value="SUPER_ADMIN">Super admin</option>
            <option value="FINANCE">Finance</option>
            <option value="SUPPORT">Support</option>
            <option value="CONTENT">Content</option>
          </select>
          <button type="button" onClick={addAdmin} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90">
            <UserPlus className="w-4 h-4" /> Add admin
          </button>
        </div>
        <div className="space-y-2">
          {admins.map((a: any) => (
            <div key={a.id} className="flex flex-wrap items-center gap-3 justify-between rounded-lg border border-border px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm font-bold text-foreground truncate">{a.full_name || a.email}</p>
                <p className="text-xs text-muted-foreground truncate">{a.email}</p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={a.admin_role}
                  onChange={(e) => updateAdmin(a.id, { admin_role: e.target.value })}
                  className="rounded-lg border border-border bg-background px-2 py-1 text-xs font-bold"
                >
                  <option value="SUPER_ADMIN">Super admin</option>
                  <option value="FINANCE">Finance</option>
                  <option value="SUPPORT">Support</option>
                  <option value="CONTENT">Content</option>
                </select>
                <button
                  type="button"
                  onClick={() => updateAdmin(a.id, { is_suspended: !a.is_suspended })}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold border ${a.is_suspended ? "bg-destructive/10 text-destructive border-destructive/20" : "border-border text-foreground hover:bg-secondary"}`}
                >
                  {a.is_suspended ? "Suspended" : "Suspend"}
                </button>
                <button
                  type="button"
                  onClick={() => removeAdmin(a.id, a.email)}
                  className="p-1.5 text-destructive hover:bg-destructive/10 rounded-lg"
                  title="Remove admin access"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
