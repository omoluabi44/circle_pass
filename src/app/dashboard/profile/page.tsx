"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession, signOut } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import toast from "react-hot-toast";

type Modal = "details" | "messages" | "account" | null;

const DEFAULT_NOTIFS = {
  ticketReceipts: true,
  reminders: true,
  announcements: true,
  following: true,
  recommendations: false,
};

function initialsFor(name?: string | null, email?: string | null) {
  const source = (name || email || "").trim();
  if (!source) return "CP";
  if (source.includes("@")) return source.slice(0, 2).toUpperCase();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function ProfilePage() {
  const { data: session, status } = useSession();
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ first_name: "", last_name: "", phone_number: "", whatsapp_number: "", whatsapp_opt_in: false });
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notifs, setNotifs] = useState(DEFAULT_NOTIFS);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("circlepass_attendee_notifs");
      if (saved) setNotifs({ ...DEFAULT_NOTIFS, ...JSON.parse(saved) });
    } catch {}
  }, []);

  useEffect(() => {
    if (status === "loading") return;
    if (status === "unauthenticated") { window.location.href = "/login?callbackUrl=/dashboard/profile"; return; }
    const token = (session as any)?.accessToken;
    if (!token) { setLoading(false); return; }
    (async () => {
      try {
        const res = await fetch(`${API_URL}/attendee/profile/`, { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) throw new Error("failed");
        const data = await res.json();
        setProfile(data);
        setForm({
          first_name: data.first_name || "",
          last_name: data.last_name || "",
          phone_number: data.phone_number || "",
          whatsapp_number: data.whatsapp_number || "",
          whatsapp_opt_in: Boolean(data.whatsapp_opt_in),
        });
      } catch {
        setError(true);
      } finally {
        setLoading(false);
      }
    })();
  }, [session, status]);

  const saveDetails = async (event: React.FormEvent) => {
    event.preventDefault();
    const token = (session as any)?.accessToken;
    if (!token || saving) return;
    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/attendee/profile/`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          first_name: form.first_name.trim(),
          last_name: form.last_name.trim(),
          phone_number: form.phone_number.trim(),
          whatsapp_number: form.whatsapp_number.trim(),
          whatsapp_opt_in: form.whatsapp_opt_in,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not save your details.");
      setProfile(data);
      toast.success("Details saved.");
      setModal(null);
    } catch (err: any) {
      toast.error(err?.message || "Could not save your details.");
    } finally {
      setSaving(false);
    }
  };

  const saveMessages = (next: typeof DEFAULT_NOTIFS) => {
    setNotifs(next);
    try { localStorage.setItem("circlepass_attendee_notifs", JSON.stringify(next)); } catch {}
  };

  const updatePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!currentPassword || !newPassword || !confirmPassword) { toast.error("Fill in all password fields."); return; }
    if (newPassword !== confirmPassword) { toast.error("New passwords do not match."); return; }
    if (newPassword.length < 8) { toast.error("New password must be at least 8 characters."); return; }
    const token = (session as any)?.accessToken;
    if (!token) return;
    setUpdatingPassword(true);
    try {
      const res = await fetch(`${API_URL}/auth/users/set_password/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword, re_new_password: confirmPassword }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.current_password?.[0] || data.new_password?.[0] || data.detail || "Failed to update password.");
        return;
      }
      toast.success("Password updated.");
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
    } catch {
      toast.error("Network error while updating password.");
    } finally {
      setUpdatingPassword(false);
    }
  };

  const deleteAccount = async () => {
    const token = (session as any)?.accessToken;
    if (!token || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_URL}/users/delete_account/`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.detail || data.message || "Failed to delete account.");
        return;
      }
      toast.success("Your account has been deleted.");
      signOut({ callbackUrl: "/" });
    } catch {
      toast.error("Network error while deleting account.");
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  if (loading) return <p className="mu c" style={{ padding: 60 }}>Loading your profile…</p>;

  if (error || !profile) {
    return (
      <div className="bx tin c" style={{ padding: 44 }}>
        <h3>We could not load your profile right now.</h3>
        <p className="mu mt8">Check your connection and try again.</p>
        <button type="button" className="bt mt16" onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  }

  const fullName = [profile.first_name, profile.last_name].filter(Boolean).join(" ") || (session?.user?.name || "CirclePass member");
  const role = (session?.user as any)?.role || "ATTENDEE";

  return (
    <>
      <div className="c">
        <span className="av" style={{ width: 96, height: 96, fontSize: 30, margin: "auto", background: "var(--in)", color: "#fff" }}>
          {initialsFor(fullName, profile.email)}
        </span>
        <h1 className="mt16">{fullName}</h1>
        <p className="mu mt4">{profile.email}</p>
        {profile.circle_level && (
          <p className="mt8">
            <span className="tag grey">{profile.circle_level}</span>
            {typeof profile.circle_points === "number" && (
              <span className="mu sm" style={{ marginLeft: 8 }}>{profile.circle_points} Circle Score points</span>
            )}
          </p>
        )}
      </div>

      <div className="ls mt32">
        {profile.circle_level ? (
          <Link href="/dashboard?score=1">
            <span className="gr">
              <h4>Circle Score</h4>
              <p className="mu sm">Your points, level and what each level opens</p>
            </span>
            <span className="mu">{profile.circle_points ?? 0}</span>
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </Link>
        ) : null}
        <Link href="/dashboard/people">
          <span className="gr">
            <h4>Your people</h4>
            <p className="mu sm">People you met through Circle Match</p>
          </span>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
        <button type="button" onClick={() => setModal("details")}>
          <span className="gr">
            <h4>Your details</h4>
            <p className="mu sm">Name, email &amp; phone number</p>
          </span>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </button>
        <button type="button" onClick={() => setModal("messages")}>
          <span className="gr">
            <h4>Messages</h4>
            <p className="mu sm">Choose what we send you</p>
          </span>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </button>
        <Link href="/help">
          <span className="gr">
            <h4>Help</h4>
            <p className="mu sm">Answers &amp; support</p>
          </span>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
        <button type="button" onClick={() => setModal("account")}>
          <span className="gr">
            <h4>Password &amp; account</h4>
            <p className="mu sm">Change your password, or close your account</p>
          </span>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </button>
        {role !== "ATTENDEE" && (
          <Link href={role === "ADMIN" ? "/admin" : "/organizer"}>
            <span className="gr">
              <h4>{role === "ADMIN" ? "Admin dashboard" : "Organiser dashboard"}</h4>
              <p className="mu sm">Manage events &amp; tickets</p>
            </span>
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </Link>
        )}
        <button type="button" onClick={() => signOut({ callbackUrl: "/login" })} style={{ color: "var(--no)" }}>
          <span className="gr">
            <h4>Log out</h4>
          </span>
        </button>
      </div>

      {modal && (
        <div className="ov" role="dialog" aria-modal="true" aria-label={modal === "details" ? "Your details" : modal === "messages" ? "Messages" : "Password and account"} onClick={() => setModal(null)}>
          <div className="sh1 wd" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="ib o x" aria-label="Close" onClick={() => setModal(null)}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>

            {modal === "details" && (
              <form onSubmit={saveDetails}>
                <h2>Your details</h2>
                <p className="mu sm mt8">This is the name and contact used for your tickets.</p>
                <div className="g2 st mt16">
                  <label className="f">
                    <span>First name</span>
                    <input className="in" value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} autoComplete="given-name" />
                  </label>
                  <label className="f">
                    <span>Last name</span>
                    <input className="in" value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} autoComplete="family-name" />
                  </label>
                </div>
                <div className="g2 st mt16">
                  <label className="f">
                    <span>Email</span>
                    <input className="in" value={profile.email || ""} readOnly type="email" />
                  </label>
                  <label className="f">
                    <span>Phone number</span>
                    <input className="in" value={form.phone_number} onChange={(e) => setForm({ ...form, phone_number: e.target.value })} type="tel" autoComplete="tel" />
                  </label>
                </div>
                <label className="f mt16">
                  <span>WhatsApp number</span>
                  <input className="in" value={form.whatsapp_number} onChange={(e) => setForm({ ...form, whatsapp_number: e.target.value })} type="tel" placeholder="+234..." />
                </label>
                <label className="row mt12" style={{ alignItems: "flex-start", gap: 10 }}>
                  <input type="checkbox" checked={form.whatsapp_opt_in} onChange={(e) => setForm({ ...form, whatsapp_opt_in: e.target.checked })} />
                  <span className="sm mu">Send me CirclePass updates on WhatsApp.</span>
                </label>
                <button type="submit" className="bt mt16 fw" disabled={saving}>{saving ? "Saving…" : "Save details"}</button>
              </form>
            )}

            {modal === "messages" && (
              <div>
                <h2>Messages</h2>
                <p className="mu sm mt8">Choose what we send you.</p>
                <div className="col g8 mt16">
                  {[
                    { key: "ticketReceipts", label: "Ticket receipts & confirmations", desc: "Always sent when you buy or get a ticket" },
                    { key: "reminders", label: "Event reminders", desc: "A reminder before events you have tickets for" },
                    { key: "announcements", label: "Organiser announcements", desc: "Changes and updates from events you bought tickets for" },
                    { key: "following", label: "Organisers you follow", desc: "When an organiser you follow publishes a new event" },
                    { key: "recommendations", label: "Recommendations", desc: "Events we think you may like" },
                  ].map((item) => (
                    <label key={item.key} className="row" style={{ alignItems: "flex-start", gap: 10, paddingBlock: 6 }}>
                      <input
                        type="checkbox"
                        checked={(notifs as any)[item.key]}
                        disabled={item.key === "ticketReceipts"}
                        onChange={(e) => saveMessages({ ...notifs, [item.key]: e.target.checked })}
                      />
                      <span>
                        <b className="sm" style={{ display: "block" }}>{item.label}</b>
                        <span className="mu sm">{item.desc}</span>
                      </span>
                    </label>
                  ))}
                </div>
                <button type="button" className="bt mt16 fw" onClick={() => { toast.success("Message preferences saved."); setModal(null); }}>Done</button>
              </div>
            )}

            {modal === "account" && (
              <div>
                <h2>Password &amp; account</h2>
                <form onSubmit={updatePassword} className="mt16">
                  <label className="f">
                    <span>Current password</span>
                    <input className="in" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" required />
                  </label>
                  <div className="g2 st mt12">
                    <label className="f">
                      <span>New password</span>
                      <input className="in" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" minLength={8} required />
                    </label>
                    <label className="f">
                      <span>Confirm new password</span>
                      <input className="in" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" required />
                    </label>
                  </div>
                  <button type="submit" className="bt mt16 fw" disabled={updatingPassword}>{updatingPassword ? "Updating…" : "Change password"}</button>
                </form>
                <div className="bx mt24" style={{ borderColor: "var(--nob)", background: "var(--nob)", padding: 18 }}>
                  <h3 style={{ color: "var(--no)" }}>Close my account</h3>
                  <p className="sm mt8" style={{ color: "var(--no)" }}>Organisers with events must contact support first. This cannot be undone.</p>
                  {confirmDelete ? (
                    <div className="row wrap mt12">
                      <button type="button" className="bt red s" disabled={deleting} onClick={deleteAccount}>{deleting ? "Closing…" : "Yes, close my account"}</button>
                      <button type="button" className="bt w2 s" onClick={() => setConfirmDelete(false)}>Keep my account</button>
                    </div>
                  ) : (
                    <button type="button" className="bt red s mt12" onClick={() => setConfirmDelete(true)}>Close my account</button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
