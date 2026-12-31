"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatLagosDateTime } from "@/lib/time";

export default function OrganizerInboxPage() {
  const { data: session } = useSession();
  const [messages, setMessages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = (session as any)?.accessToken;
    if (!token) return;
    let cancelled = false;
    fetch(`${API_URL}/organizer/inbox/`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (res) => { if (!res.ok) throw new Error(); return res.json(); })
      .then((data) => { if (!cancelled) setMessages(Array.isArray(data) ? data : (data.results || [])); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [session]);

  return (
    <>
      <div>
        <h1>Inbox</h1>
        <p className="mu mt4">Messages from attendees and CirclePass.</p>
      </div>

      {loading ? (
        <p className="mu c" style={{ padding: 50 }}>Loading messages…</p>
      ) : messages.length === 0 ? (
        <div className="bx tin c mt24" style={{ padding: 44 }}>
          <h3>No messages yet</h3>
          <p className="mu mt8">When attendees ask questions about your events or when we send important updates, they show here.</p>
        </div>
      ) : (
        <div className="ls mt24">
          {messages.map((msg) => (
            <div key={msg.id} style={{ background: !msg.is_read ? "var(--t1)" : undefined, paddingInline: 14, borderRadius: 16 }}>
              <span className="av" style={{ background: "var(--t2)", color: "var(--in)" }}>
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.500h16v11H10L5.500 20v-3.500H4z" /></svg>
              </span>
              <span className="gr">
                <div className="row sb wrap" style={{ gap: 8 }}>
                  <h4>{msg.title}</h4>
                  <span className="mu sm">{msg.created_at ? formatLagosDateTime(msg.created_at) : ""}</span>
                </div>
                <p className="mu sm" style={{ whiteSpace: "pre-wrap", marginTop: 4 }}>{msg.message}</p>
                <span className="tag mt8" style={{ display: "inline-flex" }}>{msg.type}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
