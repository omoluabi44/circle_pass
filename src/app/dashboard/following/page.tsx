"use client";
import { useSession } from "@/context/AuthContext";
import { useEffect, useState } from "react";
import { Users, Calendar, ExternalLink, Bell, Mail, MessageCircle, Loader2 } from "lucide-react";
import { toast } from "react-hot-toast";
import Link from "next/link";
import { API_URL } from "@/lib/api/config";

export default function FollowingPage() {
  const { data: session } = useSession();
  const [organizers, setOrganizers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const updatePref = async (organizerId: number, field: "notify_email" | "notify_in_app" | "notify_whatsapp", value: boolean) => {
    const token = session?.accessToken;
    if (!token) return;
    setOrganizers(prev => prev.map(o => (o.organizer_id === organizerId ? { ...o, [field]: value } : o)));
    try {
      const res = await fetch(`${API_URL}/organizers/${organizerId}/follow-prefs/`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ [field]: value }),
      });
      if (!res.ok) throw new Error("Could not update preferences.");
    } catch (e: any) {
      setOrganizers(prev => prev.map(o => (o.organizer_id === organizerId ? { ...o, [field]: !value } : o)));
      toast.error(e?.message || "Could not update preferences.");
    }
  };

  const handleUnfollow = async (organizerId: number, name: string) => {
    const token = session?.accessToken;
    if (!token) return;
    if (!confirm(`Unfollow ${name}?`)) return;
    setBusyId(organizerId);
    try {
      const res = await fetch(`${API_URL}/organizers/${organizerId}/follow-prefs/`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Could not unfollow this organiser.");
      setOrganizers(prev => prev.filter(o => o.organizer_id !== organizerId));
      toast.success(`Unfollowed ${name}.`);
    } catch (e: any) {
      toast.error(e?.message || "Could not unfollow this organiser.");
    } finally {
      setBusyId(null);
    }
  };

  useEffect(() => {
    if (!session?.accessToken) return;
    fetch(`${API_URL}/followed-organizers/`, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    })
      .then(r => r.json())
      .then(data => setOrganizers(Array.isArray(data) ? data : data.results || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [session]);

  return (
    <div className="p-6 md:p-10 max-w-5xl mx-auto">
      <div className="flex items-center gap-3 mb-8">
        <Users className="w-6 h-6 text-primary" />
        <h1 className="text-2xl font-bold text-foreground">Following</h1>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1,2,3].map(i => (
            <div key={i} className="bg-card border border-border rounded-2xl p-5 animate-pulse flex gap-4">
              <div className="w-14 h-14 bg-muted rounded-full" />
              <div className="flex-1">
                <div className="h-4 bg-muted rounded w-1/3 mb-2" />
                <div className="h-3 bg-muted rounded w-1/4" />
              </div>
            </div>
          ))}
        </div>
      ) : organizers.length === 0 ? (
        <div className="text-center py-20">
          <Users className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-bold text-foreground mb-2">Not following anyone yet</h3>
          <p className="text-muted-foreground mb-6">Follow organisers to stay updated on their events.</p>
          <Link href="/events" className="inline-flex px-6 py-3 bg-primary text-primary-foreground rounded-xl font-bold hover:bg-primary/90 transition-colors">
            Discover Events
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {organizers.map((item: any) => {
            const org = item.organizer || item;
            return (
              <div key={org.id || item.id} className="bg-card border border-border rounded-2xl p-5 space-y-4 hover:shadow-md hover:border-primary/30 transition-all">
                <div className="flex items-center gap-4">
                <div className="w-14 h-14 bg-primary/10 rounded-full flex items-center justify-center text-primary font-bold text-xl">
                  {(org.company_name || 'O')[0].toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-bold text-foreground truncate">{org.company_name || 'Organiser'}</h3>
                  <div className="flex items-center gap-4 text-sm text-muted-foreground">
                    {item.follower_count !== undefined && <span>{item.follower_count} followers</span>}
                    {item.upcoming_event_count !== undefined && (
                      <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{item.upcoming_event_count} upcoming</span>
                    )}
                  </div>
                </div>
                <div className="shrink-0 flex items-center gap-1.5">
                  <Link href={`/organizers/${item.organizer_id || org.id}`} className="p-2 text-muted-foreground hover:text-primary transition-colors" title="View organiser">
                    <ExternalLink className="w-5 h-5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleUnfollow(item.organizer_id || org.id, org.company_name || "this organiser")}
                    disabled={busyId === (item.organizer_id || org.id)}
                    className="px-3 py-1.5 rounded-lg border border-border text-xs font-bold text-foreground hover:bg-secondary disabled:opacity-60"
                  >
                    {busyId === (item.organizer_id || org.id) ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Unfollow"}
                  </button>
                </div>
                </div>
                <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-border text-xs">
                  <span className="font-bold uppercase tracking-wider text-muted-foreground">Send me:</span>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={item.notify_email !== false} onChange={e => updatePref(item.organizer_id || org.id, "notify_email", e.target.checked)} className="accent-[#6366f1]" />
                    <Mail className="w-3.5 h-3.5 text-muted-foreground" /> Email
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={item.notify_in_app !== false} onChange={e => updatePref(item.organizer_id || org.id, "notify_in_app", e.target.checked)} className="accent-[#6366f1]" />
                    <Bell className="w-3.5 h-3.5 text-muted-foreground" /> In-app
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-muted-foreground" title="WhatsApp alerts will be available once WhatsApp updates are live">
                    <input type="checkbox" checked={Boolean(item.notify_whatsapp)} onChange={e => updatePref(item.organizer_id || org.id, "notify_whatsapp", e.target.checked)} className="accent-[#6366f1]" />
                    <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
