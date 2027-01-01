"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle, Loader2, Plus, RefreshCw, ShieldCheck, Trash2, UserRound,
} from "lucide-react";
import { toast } from "react-hot-toast";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatLagosDate } from "@/lib/time";

type AdminRole = "SUPER_ADMIN" | "FINANCE" | "SUPPORT" | "CONTENT";

type AdminAccount = {
  id: number;
  email: string;
  full_name: string;
  admin_role: AdminRole;
  is_active: boolean;
  is_suspended: boolean;
  is_superuser: boolean;
  date_joined: string;
};

const ROLES: { value: AdminRole; label: string; blurb: string }[] = [
  { value: "SUPER_ADMIN", label: "Super admin", blurb: "Everything — people, money, events, settings and the admin team" },
  { value: "FINANCE", label: "Finance", blurb: "Withdrawals, refunds and money reports" },
  { value: "SUPPORT", label: "Support", blurb: "People, orders, tickets and messages" },
  { value: "CONTENT", label: "Content", blurb: "Events, gallery reports and categories" },
];

function roleLabel(role: string) {
  return ROLES.find((r) => r.value === role)?.label || role || "Super admin";
}
function roleBlurb(role: string) {
  return ROLES.find((r) => r.value === role)?.blurb || "";
}

const EMPTY_FORM = { full_name: "", email: "", password: "", admin_role: "SUPPORT" as AdminRole };

export default function AdminTeamPage() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const currentUserId = (session as any)?.user?.id as number | undefined;

  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/admin/admins/`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.detail || "Could not load the admin team.");
      }
      setAdmins(Array.isArray(json) ? json : []);
    } catch (err: any) {
      setError(err?.message || "Could not load the admin team.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const changeRole = async (admin: AdminAccount, admin_role: AdminRole) => {
    if (!token || admin_role === admin.admin_role) return;
    setBusyId(admin.id);
    try {
      const res = await fetch(`${API_URL}/admin/admins/${admin.id}/`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ admin_role }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.detail || "Could not change this role.");
      setAdmins((prev) => prev.map((a) => (a.id === admin.id ? { ...a, ...json } : a)));
      toast.success(`${admin.full_name || admin.email} is now ${roleLabel(admin_role)}.`);
    } catch (err: any) {
      toast.error(err?.message || "Could not change this role.");
    } finally {
      setBusyId(null);
    }
  };

  const toggleSuspend = async (admin: AdminAccount) => {
    if (!token) return;
    const next = !admin.is_suspended;
    if (!confirm(next ? `Suspend ${admin.email}? They will not be able to sign in.` : `Reactivate ${admin.email}?`)) return;
    setBusyId(admin.id);
    try {
      const res = await fetch(`${API_URL}/admin/admins/${admin.id}/`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ is_suspended: next }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.detail || "Could not update this account.");
      setAdmins((prev) => prev.map((a) => (a.id === admin.id ? { ...a, ...json } : a)));
      toast.success(next ? "Admin account suspended." : "Admin account reactivated.");
    } catch (err: any) {
      toast.error(err?.message || "Could not update this account.");
    } finally {
      setBusyId(null);
    }
  };

  const removeAdmin = async (admin: AdminAccount) => {
    if (!token) return;
    if (!confirm(`Remove admin access for ${admin.email}? Their account stays, but they lose the admin dashboard.`)) return;
    setBusyId(admin.id);
    try {
      const res = await fetch(`${API_URL}/admin/admins/${admin.id}/`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.detail || "Could not remove admin access.");
      setAdmins((prev) => prev.filter((a) => a.id !== admin.id));
      toast.success("Admin access removed.");
    } catch (err: any) {
      toast.error(err?.message || "Could not remove admin access.");
    } finally {
      setBusyId(null);
    }
  };

  const addAdmin = async () => {
    if (!token) return;
    setAdding(true);
    try {
      const res = await fetch(`${API_URL}/admin/admins/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(form),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.detail || "Could not add this person.");
      setForm(EMPTY_FORM);
      setShowAdd(false);
      toast.success("Admin account created.");
      setReloadKey((key) => key + 1);
    } catch (err: any) {
      toast.error(err?.message || "Could not add this person.");
    } finally {
      setAdding(false);
    }
  };

  const canSubmit = form.email.trim().includes("@") && form.password.length >= 8 && !adding;

  return (
    <div>
      <div className="row sb wrap g8">
        <div>
          <h1>Admin team</h1>
          <p className="mu mt4">Each person sees only their part. Only Super admins can change this team.</p>
        </div>
        <div className="row g8">
          <button type="button" className="bt w2 s" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}>
            {loading ? <Loader2 className="i spin" /> : <RefreshCw className="i" />}
            Refresh
          </button>
          {!error && (
            <button type="button" className="bt s" onClick={() => setShowAdd((value) => !value)}>
              <Plus className="i" /> Add a person
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="adm-alert no mt24" role="alert">
          <AlertCircle className="i" />
          <span>{error}</span>
        </div>
      )}

      {!error && showAdd && (
        <div className="bx mt24 adm-form-card">
          <h2>Add a person</h2>
          <p className="mu sm mt4">They can sign in with this email and temporary password, and should change it after.</p>
          <div className="adm-form-grid mt16">
            <div>
              <label className="lbl" htmlFor="admin-full-name">Full name</label>
              <input id="admin-full-name" className="ip" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="e.g. Ada Obi" />
            </div>
            <div>
              <label className="lbl" htmlFor="admin-email">Email</label>
              <input id="admin-email" className="ip" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@thecirclepass.com" />
            </div>
            <div>
              <label className="lbl" htmlFor="admin-password">Temporary password</label>
              <input id="admin-password" className="ip" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="At least 8 characters" />
            </div>
            <div>
              <label className="lbl" htmlFor="admin-role">Role</label>
              <select id="admin-role" className="ip" value={form.admin_role} onChange={(e) => setForm({ ...form, admin_role: e.target.value as AdminRole })}>
                {ROLES.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
              </select>
            </div>
          </div>
          <div className="row wrap g8 mt16">
            <button type="button" className="bt" onClick={addAdmin} disabled={!canSubmit}>
              {adding ? <Loader2 className="i spin" /> : <Plus className="i" />}
              {adding ? "Adding…" : "Add to team"}
            </button>
            <button type="button" className="bt w2" onClick={() => { setShowAdd(false); setForm(EMPTY_FORM); }} disabled={adding}>
              Cancel
            </button>
            {form.admin_role && <span className="mu sm">{roleBlurb(form.admin_role)}</span>}
          </div>
        </div>
      )}

      {loading && admins.length === 0 && !error ? (
        <div className="adm-state">
          <Loader2 className="i spin" aria-hidden="true" />
          <p>Loading the admin team…</p>
        </div>
      ) : !error && admins.length === 0 ? (
        <div className="bx mt24 adm-empty">
          <b>No admin accounts found.</b>
          <p className="mu sm mt4">Add a person to give them access to this dashboard.</p>
        </div>
      ) : (
        <div className="bx mt24" style={{ padding: "8px 20px" }}>
          <div className="ls">
            {admins.map((admin) => {
              const isSelf = admin.id === currentUserId;
              const suspended = admin.is_suspended || !admin.is_active;
              return (
                <div key={admin.id} className="adm-team-row">
                  <span className="av" style={{ width: 42, height: 42, fontSize: 15 }}>
                    {(admin.full_name || admin.email || "?").slice(0, 1).toUpperCase()}
                  </span>
                  <div className="gr" style={{ minWidth: 0 }}>
                    <div className="row wrap g8">
                      <h4 style={{ margin: 0 }}>{admin.full_name || admin.email}</h4>
                      {isSelf && <span className="tag g">You</span>}
                      {suspended && <span className="tag no">Suspended</span>}
                      {admin.is_superuser && <span className="tag g"><ShieldCheck className="i" style={{ width: 13, height: 13 }} /> Root</span>}
                    </div>
                    <p className="mu sm" style={{ marginTop: 2 }}>{admin.email}</p>
                    <p className="mu sm" style={{ marginTop: 2 }}>
                      {roleLabel(admin.admin_role)} · {roleBlurb(admin.admin_role)}
                      {admin.date_joined ? ` · joined ${formatLagosDate(admin.date_joined)}` : ""}
                    </p>
                  </div>
                  <div className="adm-team-actions">
                    <label className="sr-only" htmlFor={`role-${admin.id}`}>Role for {admin.email}</label>
                    <select
                      id={`role-${admin.id}`}
                      className="ip"
                      value={admin.admin_role}
                      disabled={busyId === admin.id || isSelf}
                      onChange={(e) => changeRole(admin, e.target.value as AdminRole)}
                      title={isSelf ? "You cannot change your own Super admin role" : "Change role"}
                      style={{ minWidth: 140, minHeight: 40, padding: "6px 10px", fontSize: 14 }}
                    >
                      {ROLES.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
                    </select>
                    <button
                      type="button"
                      className="bt w2 s"
                      disabled={busyId === admin.id || isSelf}
                      onClick={() => toggleSuspend(admin)}
                      title={isSelf ? "You cannot suspend your own account" : undefined}
                    >
                      {suspended ? "Reactivate" : "Suspend"}
                    </button>
                    <button
                      type="button"
                      className="ib o"
                      disabled={busyId === admin.id || isSelf}
                      onClick={() => removeAdmin(admin)}
                      aria-label={`Remove admin access for ${admin.email}`}
                      title={isSelf ? "You cannot remove your own admin access" : "Remove admin access"}
                      style={{ color: "var(--no)" }}
                    >
                      {busyId === admin.id ? <Loader2 className="i spin" /> : <Trash2 className="i" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="bx mt24 adm-note">
        <UserRound className="i" style={{ width: 20, height: 20, color: "var(--in)" }} />
        <div>
          <b>How access works</b>
          <p className="mu sm mt4">Role changes take effect immediately and are written to the activity log. Suspended admins keep their account but cannot sign in.</p>
        </div>
      </div>
    </div>
  );
}
