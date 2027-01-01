"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { koboToNaira } from "@/lib/voting";
import {
  conferenceApi, formatConferenceDate, formatConferenceTime, errorMessage,
} from "@/lib/conference";

export function CommunityClient({ slug }: { slug: string }) {
  const { data: session } = useSession();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<any>(null);
  const [join, setJoin] = useState({ name: "", email: "" });
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const res = await conferenceApi(`/communities/${encodeURIComponent(slug)}/`);
    if (!res.ok) setError(errorMessage(res.data, "This community could not be found."));
    else setData(res.data);
    setLoading(false);
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const user = session?.user as any;
    if (user) setJoin((prev) => ({ name: prev.name || user.name || "", email: prev.email || user.email || "" }));
  }, [session]);

  const submitJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError("");
    setNotice("");
    if (!join.email.includes("@")) { setJoinError("Enter a valid email address."); return; }
    setJoinBusy(true);
    try {
      const res = await conferenceApi(`/communities/${encodeURIComponent(slug)}/join/`, {
        method: "POST",
        body: JSON.stringify(join),
      });
      if (!res.ok) { setJoinError(errorMessage(res.data, "Could not join this community.")); return; }
      setNotice(res.data?.message || "You joined this community.");
      setData((prev: any) => prev ? { ...prev, member_count: res.data?.member_count ?? prev.member_count } : prev);
    } finally {
      setJoinBusy(false);
    }
  };

  if (loading) return <main className="v7"><div className="v7-empty">Loading community…</div></main>;
  if (error || !data) {
    return (
      <main className="v7">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Community not available</h2>
          <p className="v7-mu">{error || "This community could not be found."}</p>
          <Link className="bt v7-mt" href="/events">Browse events</Link>
        </div>
      </main>
    );
  }

  const isOpen = data.status === "ACTIVE";
  const renderEvent = (item: any) => (
    <article key={item.id} className="v7-card tight" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {item.cover_image && (
        <Link href={`/e/${item.slug}`} style={{ display: "block", borderRadius: 14, overflow: "hidden", aspectRatio: "16/9", background: "var(--t1)" }}>
          <img src={item.cover_image} alt={item.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </Link>
      )}
      <div className="v7-row" style={{ gap: 6 }}>
        <span className="v7-tag">{formatConferenceDate(item.start_time)}</span>
        <span className="v7-tag">{formatConferenceTime(item.start_time)}</span>
      </div>
      <h3 style={{ fontSize: 19 }}>{item.title}</h3>
      <p className="v7-small v7-mu">{item.venue_name || (item.is_online ? "Online" : "Venue to be announced")}{item.city ? `, ${item.city}` : ""}</p>
      <div className="v7-between" style={{ marginTop: "auto", paddingTop: 4 }}>
        <span className="v7-small" style={{ fontWeight: 700 }}>{item.min_price_kobo == null ? "Tickets" : item.is_free ? "Free" : `From ${koboToNaira(item.min_price_kobo)}`}</span>
        <div className="v7-actions">
          <Link className="bt w2" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} href={`/e/${item.slug}`}>View</Link>
          {!item.is_sold_out && <Link className="bt" style={{ minHeight: 38, padding: "0 12px", fontSize: 13 }} href={`/events/${item.slug}/checkout`}>Get ticket</Link>}
        </div>
      </div>
    </article>
  );

  return (
    <main className="v7 pgin" tabIndex={-1}>
      <section className="v7-card" style={{ padding: 0, overflow: "hidden" }}>
        {data.cover_image && (
          <div style={{ aspectRatio: "21/8", background: "var(--t1)", overflow: "hidden" }}>
            <img src={data.cover_image} alt={data.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </div>
        )}
        <div style={{ padding: "clamp(20px,3vw,34px)" }}>
          <span className="v7-eyebrow">Community</span>
          <h1 style={{ fontSize: "clamp(30px,4.6vw,50px)", letterSpacing: "-.045em", lineHeight: 1.04, margin: "8px 0 10px" }}>{data.name}</h1>
          {data.description && <p className="v7-mu" style={{ maxWidth: 720 }}>{data.description}</p>}
          <div className="v7-row v7-mt" style={{ gap: 8 }}>
            <span className="v7-tag">{data.member_count} member{data.member_count === 1 ? "" : "s"}</span>
            <span className="v7-tag">{data.meetups_count} meet-up{data.meetups_count === 1 ? "" : "s"}</span>
            {data.status !== "ACTIVE" && <span className="v7-tag no">{data.status === "REPORTED" ? "Under review" : data.status}</span>}
            {data.organizer_name && <span className="v7-small v7-mu">Hosted by {data.organizer_name}</span>}
          </div>
          {data.venue_name && <p className="v7-small v7-mu" style={{ marginTop: 8 }}>{data.venue_name}{data.city ? `, ${data.city}` : ""}</p>}
        </div>
      </section>

      <div className="v7-split v7-mt" style={{ marginTop: 22 }}>
        <section>
          <h2 style={{ fontSize: 26, marginBottom: 12 }}>Upcoming meet-ups</h2>
          {data.upcoming?.length ? (
            <div className="v7-grid">{data.upcoming.map(renderEvent)}</div>
          ) : (
            <div className="v7-empty">
              <h3 style={{ fontSize: 22, marginBottom: 6 }}>No meet-ups coming up</h3>
              <p className="v7-small v7-mu">When the organiser adds the next date, it will appear here.</p>
            </div>
          )}
          {data.past?.length > 0 && (
            <div style={{ marginTop: 24 }}>
              <h2 style={{ fontSize: 20, marginBottom: 10 }}>Past meet-ups</h2>
              <div className="v7-col" style={{ gap: 8 }}>
                {data.past.slice(0, 6).map((item: any) => (
                  <Link key={item.id} href={`/e/${item.slug}`} className="v7-between v7-small" style={{ border: "1px solid var(--ln)", borderRadius: 14, padding: "10px 12px" }}>
                    <span><strong>{item.title}</strong> · {formatConferenceDate(item.start_time)}</span>
                    <span className="v7-mu">Open</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>

        <aside className="v7-card">
          <span className="v7-eyebrow">Join this community</span>
          <h2 style={{ fontSize: 22, margin: "4px 0 8px" }}>Meet people who keep coming back</h2>
          {data.status !== "ACTIVE" ? (
            <p className="v7-small v7-mu">This community is not taking new members right now.</p>
          ) : notice ? (
            <div className="v7-ok" role="status">{notice}</div>
          ) : (
            <form className="v7-col" onSubmit={submitJoin} noValidate>
              {joinError && <div className="v7-err" role="alert">{joinError}</div>}
              <label className="v7-label">Your name<input className="in" value={join.name} onChange={(e) => setJoin({ ...join, name: e.target.value })} placeholder="Your name" /></label>
              <label className="v7-label">Email<input className="in" type="email" value={join.email} onChange={(e) => setJoin({ ...join, email: e.target.value })} placeholder="you@email.com" required /></label>
              <button type="submit" className="bt" disabled={joinBusy}>{joinBusy ? "Joining…" : "Join community"}</button>
              <p className="v7-small v7-mu">Free to join. Joining does not buy a ticket — pick a date and get a ticket for the meet-up you want.</p>
            </form>
          )}
        </aside>
      </div>
    </main>
  );
}
