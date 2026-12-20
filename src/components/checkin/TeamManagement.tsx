'use client';

import { useState, useEffect, useCallback } from 'react';
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatLagosTime } from "@/lib/time";
import { Users, UserPlus, Trash2, Shield, User, Mail, Send, X, Crown, Eye } from 'lucide-react';

export function TeamManagement({ eventId }: { eventId?: string }) {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [members, setMembers] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    email: '',
    role: 'CO_HOST',
    scope: eventId ? 'event' : 'all',
    event_id: '',
  });
  const [inviteStatus, setInviteStatus] = useState({ loading: false, error: '', success: '' });
  const [actionStatus, setActionStatus] = useState<{ id: number | null; type: string; error?: string; success?: string } | null>(null);

  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyData, setHistoryData] = useState<any>(null);

  const listUrl = eventId ? `${API_URL}/events/${eventId}/team/` : `${API_URL}/organizer/team/`;
  const detailUrl = (memberId: number) =>
    eventId ? `${API_URL}/events/${eventId}/team/${memberId}/` : `${API_URL}/organizer/team/${memberId}/`;

  const fetchMembers = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(listUrl, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setMembers(await res.json());
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [token, listUrl]);

  useEffect(() => {
    fetchMembers();
  }, [fetchMembers]);

  useEffect(() => {
    if (eventId || !token) return;
    fetch(`${API_URL}/events/`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        const list = Array.isArray(data) ? data : (data.results || []);
        setEvents(list);
      })
      .catch(() => {});
  }, [eventId, token]);

  // "Add co-host" / "Add scanner" links from Overview can open the invite box directly.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const invite = new URLSearchParams(window.location.search).get("invite");
    if (!invite) return;
    const role = (invite === "scanner" || invite === "SCANNER") ? "SCANNER" : "CO_HOST";
    setInviteForm((prev) => ({ ...prev, role }));
    setShowInviteModal(true);
  }, []);

  const handleViewHistory = async (memberId: number) => {
    setShowHistoryModal(true);
    setHistoryLoading(true);
    setHistoryData(null);
    try {
      const res = await fetch(detailUrl(memberId), { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setHistoryData(await res.json());
    } catch (e) {
      console.error(e);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteStatus({ loading: true, error: '', success: '' });
    try {
      const payload: any = {
        email: inviteForm.email,
        role: inviteForm.role,
        scope: eventId ? inviteForm.scope : (inviteForm.scope === 'event' ? 'event' : 'all'),
      };
      if (!eventId && inviteForm.scope === 'event') {
        if (!inviteForm.event_id) {
          setInviteStatus({ loading: false, error: 'Choose an event for this invitation.', success: '' });
          return;
        }
        payload.event_id = inviteForm.event_id;
      }
      const res = await fetch(listUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setInviteStatus({ loading: false, error: '', success: 'Invitation sent successfully!' });
        setInviteForm((prev) => ({ ...prev, email: '' }));
        fetchMembers();
        setTimeout(() => setShowInviteModal(false), 1400);
      } else {
        const err = await res.json().catch(() => ({}));
        setInviteStatus({ loading: false, error: err.detail || 'Failed to send invite.', success: '' });
      }
    } catch {
      setInviteStatus({ loading: false, error: 'Network error.', success: '' });
    }
  };

  const handleResend = async (memberId: number) => {
    if (!confirm("Resend this invitation email?")) return;
    setActionStatus({ id: memberId, type: 'resend' });
    try {
      const res = await fetch(detailUrl(memberId), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setActionStatus({ id: memberId, type: 'resend', success: data.detail || 'Invitation resent.' });
        setTimeout(() => setActionStatus(null), 2500);
      } else {
        setActionStatus({ id: memberId, type: 'resend', error: data.detail || 'Could not resend invite.' });
      }
    } catch {
      setActionStatus({ id: memberId, type: 'resend', error: 'Network error.' });
    }
  };

  const handleRevoke = async (member: any) => {
    const verb = member.status === 'ACTIVE' ? 'remove this team member' : 'cancel this invitation';
    if (!confirm(`Are you sure you want to ${verb}?`)) return;
    setActionStatus({ id: member.id, type: 'remove' });
    try {
      const res = await fetch(detailUrl(member.id), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        fetchMembers();
        setActionStatus(null);
      } else {
        const data = await res.json().catch(() => ({}));
        setActionStatus({ id: member.id, type: 'remove', error: data.detail || 'Could not remove this member.' });
      }
    } catch {
      setActionStatus({ id: member.id, type: 'remove', error: 'Network error.' });
    }
  };

  if (loading) {
    return <div className="animate-pulse flex space-x-4"><div className="flex-1 space-y-4 py-1"><div className="h-4 bg-muted rounded w-3/4"></div></div></div>;
  }

  const ownerMember = members.find((m) => m.is_owner || m.role === 'OWNER');
  const currentEmail = (session?.user?.email || '').toLowerCase();
  const canRemove = Boolean(ownerMember && currentEmail === String(ownerMember.email || '').toLowerCase());

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3">
        <div>
          <h3 className="text-lg font-semibold text-foreground">Event Team</h3>
          <p className="text-sm text-muted-foreground">
            {eventId
              ? 'Co-hosts can help manage this event. Scanners only get PassControl for this event.'
              : 'Invite co-hosts or scanners who help across all your events, or assign them to a specific event.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setInviteForm((prev) => ({ ...prev, role: 'CO_HOST' }));
              setShowInviteModal(true);
            }}
            className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-bold hover:bg-primary/90 transition-colors shadow-sm"
          >
            <UserPlus size={16} /> Add co-host
          </button>
          <button
            type="button"
            onClick={() => {
              setInviteForm((prev) => ({ ...prev, role: 'SCANNER' }));
              setShowInviteModal(true);
            }}
            className="flex items-center gap-2 px-4 py-2 bg-background border border-border text-foreground rounded-lg text-sm font-bold hover:bg-secondary transition-colors"
          >
            <UserPlus size={16} /> Add scanner
          </button>
        </div>
      </div>

      <div className="bg-card rounded-xl border border-border overflow-x-auto shadow-sm">
        <table className="w-full text-sm text-left min-w-[760px]">
          <thead className="text-xs text-muted-foreground uppercase bg-secondary/60 border-b border-border">
            <tr>
              <th className="px-5 py-4 font-semibold">Member</th>
              <th className="px-5 py-4 font-semibold">Role</th>
              <th className="px-5 py-4 font-semibold">Access Scope</th>
              <th className="px-5 py-4 font-semibold">Status</th>
              <th className="px-5 py-4 font-semibold">Scans</th>
              <th className="px-5 py-4 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {members.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-6 py-8 text-center text-muted-foreground">
                  <Users className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
                  No team members added yet.
                </td>
              </tr>
            ) : (
              members.map((member: any) => {
                const isOwner = member.is_owner || member.role === 'OWNER';
                const isCoHost = member.role === 'CO_HOST' || member.role === 'ORGANIZER_ADMIN';
                const isPending = member.status !== 'ACTIVE';
                const showOwnerControls = isOwner && !canRemove;
                return (
                  <tr key={`${member.id}-${member.email}`} className="hover:bg-secondary/30 transition-colors">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                          {isOwner ? <Crown size={15} /> : <User size={15} />}
                        </div>
                        <div>
                          <div className="font-semibold text-foreground">{member.email}</div>
                          {isOwner && <div className="text-[11px] text-muted-foreground">Account owner</div>}
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-1.5">
                        <Shield size={14} className={isCoHost ? 'text-primary' : 'text-blue-500'} />
                        <span className="font-medium text-foreground">
                          {isOwner ? 'Owner' : (member.role_label || (isCoHost ? 'Co-host' : 'Scanner'))}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-muted-foreground">{isOwner ? 'All events' : member.scope}</td>
                    <td className="px-5 py-4">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                        !isPending
                          ? 'bg-success/10 text-success border-success/20'
                          : 'bg-warning/10 text-warning border-warning/20'
                      }`}>
                        {!isPending ? 'Active' : 'Pending invite'}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-muted-foreground font-semibold">{member.scan_count || 0}</td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex flex-wrap justify-end items-center gap-1.5">
                        {!isOwner && !isPending && (
                          <button
                            type="button"
                            onClick={() => handleViewHistory(member.id)}
                            className="text-primary hover:bg-primary/10 px-2.5 py-1.5 rounded-lg transition-colors text-xs font-bold inline-flex items-center gap-1"
                            title="View scan history"
                          >
                            <Eye size={14} /> History
                          </button>
                        )}
                        {!isOwner && isPending && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleResend(member.id)}
                              disabled={actionStatus?.id === member.id}
                              className="text-primary hover:bg-primary/10 px-2.5 py-1.5 rounded-lg transition-colors text-xs font-bold inline-flex items-center gap-1 disabled:opacity-60"
                            >
                              <Send size={13} /> Resend
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRevoke(member)}
                              disabled={actionStatus?.id === member.id}
                              className="text-destructive hover:bg-destructive/10 px-2.5 py-1.5 rounded-lg transition-colors text-xs font-bold inline-flex items-center gap-1 disabled:opacity-60"
                            >
                              <X size={14} /> Cancel invite
                            </button>
                          </>
                        )}
                        {!isOwner && !isPending && canRemove && (
                          <button
                            type="button"
                            onClick={() => handleRevoke(member)}
                            disabled={actionStatus?.id === member.id}
                            className="text-destructive hover:bg-destructive/10 px-2.5 py-1.5 rounded-lg transition-colors text-xs font-bold inline-flex items-center gap-1 disabled:opacity-60"
                            title="Remove team member"
                          >
                            <Trash2 size={14} /> Remove
                          </button>
                        )}
                        {isOwner && (
                          <span className="text-xs text-muted-foreground">{showOwnerControls ? 'Owner' : 'You'}</span>
                        )}
                      </div>
                      {actionStatus && actionStatus.id === member.id && (actionStatus.error || actionStatus.success) && (
                        <p className={`text-xs mt-1 ${actionStatus.error ? 'text-destructive' : 'text-success'}`}>
                          {actionStatus.error || actionStatus.success}
                        </p>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-card rounded-2xl w-full max-w-md shadow-xl overflow-hidden border border-border">
            <div className="px-6 py-4 border-b border-border flex justify-between items-center">
              <h3 className="text-lg font-semibold text-foreground">Invite Team Member</h3>
              <button type="button" onClick={() => setShowInviteModal(false)} className="text-muted-foreground hover:text-foreground">×</button>
            </div>
            <form onSubmit={handleInvite} className="p-6 space-y-5">
              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-1.5">Email Address</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Mail className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <input
                    type="email"
                    required
                    value={inviteForm.email}
                    onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                    className="block w-full pl-10 pr-3 py-2.5 border border-border rounded-lg bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                    placeholder="colleague@example.com"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-1.5">Role</label>
                <select
                  value={inviteForm.role}
                  onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}
                  className="w-full px-3 py-2.5 border border-border rounded-lg bg-background text-sm"
                >
                  <option value="CO_HOST">Co-host: manage the event, no money or owner actions</option>
                  <option value="SCANNER">Scanner: PassControl only, no sales or contact data</option>
                </select>
              </div>
              {!eventId && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-1.5">Access Scope</label>
                    <select
                      value={inviteForm.scope}
                      onChange={(e) => setInviteForm({ ...inviteForm, scope: e.target.value })}
                      className="w-full px-3 py-2.5 border border-border rounded-lg bg-background text-sm"
                    >
                      <option value="all">All events (helps on every event)</option>
                      <option value="event">One specific event</option>
                    </select>
                  </div>
                  {inviteForm.scope === 'event' && (
                    <div>
                      <label className="block text-sm font-medium text-muted-foreground mb-1.5">Event</label>
                      <select
                        value={inviteForm.event_id}
                        onChange={(e) => setInviteForm({ ...inviteForm, event_id: e.target.value })}
                        className="w-full px-3 py-2.5 border border-border rounded-lg bg-background text-sm"
                        required
                      >
                        <option value="">Select an event...</option>
                        {events.map((ev: any) => (
                          <option key={ev.id} value={ev.id}>{ev.title}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              )}
              {inviteStatus.error && <div className="text-destructive text-sm bg-destructive/10 p-2 rounded">{inviteStatus.error}</div>}
              {inviteStatus.success && <div className="text-success text-sm bg-success/10 p-2 rounded">{inviteStatus.success}</div>}
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowInviteModal(false)}
                  className="flex-1 px-4 py-2.5 border border-border rounded-lg text-foreground font-bold hover:bg-secondary text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={inviteStatus.loading}
                  className="flex-1 px-4 py-2.5 bg-primary text-primary-foreground rounded-lg font-bold hover:bg-primary/90 disabled:opacity-50 text-sm"
                >
                  {inviteStatus.loading ? 'Sending...' : 'Send Invitation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-card rounded-2xl w-full max-w-lg max-h-[85vh] shadow-xl overflow-hidden border border-border flex flex-col">
            <div className="px-6 py-4 border-b border-border flex justify-between items-center">
              <div>
                <h3 className="text-lg font-semibold text-foreground">Scan History</h3>
                {historyData?.member_email && <p className="text-xs text-muted-foreground">{historyData.member_email}</p>}
              </div>
              <button type="button" onClick={() => setShowHistoryModal(false)} className="text-muted-foreground hover:text-foreground">×</button>
            </div>
            <div className="p-6 overflow-y-auto">
              {historyLoading ? (
                <div className="text-center py-8 text-muted-foreground">Loading history...</div>
              ) : !historyData || !historyData.recent_scans || historyData.recent_scans.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">No scans yet.</p>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground mb-3">Total scans: {historyData.total_scans}</p>
                  {historyData.recent_scans.map((scan: any) => (
                    <div key={scan.id} className="flex items-center justify-between p-3 rounded-xl border border-border">
                      <div>
                        <p className="font-semibold text-foreground text-sm">{scan.attendee_name || 'Guest'}</p>
                        <p className="text-xs text-muted-foreground">{scan.ticket_type} • {formatLagosTime(scan.scanned_at)}</p>
                      </div>
                      <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-success/10 text-success">{scan.status}</span>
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
