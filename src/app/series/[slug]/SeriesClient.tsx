"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { koboToNaira } from "@/lib/voting";
import {
  conferenceApi, formatConferenceDate, formatConferenceTime, errorMessage,
} from "@/lib/conference";

export function SeriesClient({ slug }: { slug: string }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const res = await conferenceApi(`/series/${encodeURIComponent(slug)}/`);
      if (!res.ok) setError(errorMessage(res.data, "This series could not be found."));
      else setData(res.data);
      setLoading(false);
    })();
  }, [slug]);

  if (loading) return <main className="v7"><div className="v7-empty">Loading dates…</div></main>;
  if (error || !data) {
    return (
      <main className="v7">
        <div className="v7-empty">
          <h2 style={{ fontSize: 24, marginBottom: 8 }}>Dates not available</h2>
          <p className="v7-mu">{error || "This recurring event could not be found."}</p>
          <Link className="bt v7-mt" href="/events">Browse events</Link>
        </div>
      </main>
    );
  }

  const renderCard = (item: any) => (
    <article key={item.id} className="v7-card tight" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {item.cover_image && (
        <Link href={`/e/${item.slug}`} style={{ display: "block", borderRadius: 16, overflow: "hidden", aspectRatio: "16/9", background: "var(--t1)" }}>
          <img src={item.cover_image} alt={item.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </Link>
      )}
      <div className="v7-row" style={{ gap: 6 }}>
        <span className="v7-tag">{formatConferenceDate(item.start_time)}</span>
        <span className="v7-tag">{formatConferenceTime(item.start_time)}</span>
        {item.is_sold_out && <span className="v7-tag no">Sold out</span>}
      </div>
      <div>
        <h2 style={{ fontSize: 21 }}>{item.title}</h2>
        <p className="v7-small v7-mu" style={{ marginTop: 4 }}>{item.venue_name || (item.is_online ? "Online" : "Venue to be announced")}{item.city ? `, ${item.city}` : ""}</p>
      </div>
      <div className="v7-between" style={{ marginTop: "auto", paddingTop: 4 }}>
        <span className="v7-small" style={{ fontWeight: 700 }}>{item.min_price_kobo == null ? "Tickets" : item.is_free ? "Free" : `From ${koboToNaira(item.min_price_kobo)}`}</span>
        <div className="v7-actions">
          <Link className="bt w2" style={{ minHeight: 40, padding: "0 14px", fontSize: 13 }} href={`/e/${item.slug}`}>View date</Link>
          {!item.is_sold_out && (
            <Link className="bt" style={{ minHeight: 40, padding: "0 14px", fontSize: 13 }} href={`/events/${item.slug}/checkout`}>Get tickets</Link>
          )}
        </div>
      </div>
    </article>
  );

  return (
    <main className="v7 pgin" tabIndex={-1}>
      <section className="v7-card" style={{ padding: 0, overflow: "hidden" }}>
        {data.cover_image && (
          <div style={{ aspectRatio: "21/8", background: "var(--t1)", overflow: "hidden" }}>
            <img src={data.cover_image} alt={data.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </div>
        )}
        <div style={{ padding: "clamp(20px,3vw,34px)" }}>
          <span className="v7-eyebrow">Recurring event · One link for every date</span>
          <h1 style={{ fontSize: "clamp(30px,4.6vw,50px)", letterSpacing: "-.045em", lineHeight: 1.04, margin: "8px 0 10px" }}>{data.title}</h1>
          {data.description && <p className="v7-mu" style={{ maxWidth: 720 }}>{data.description}</p>}
          <div className="v7-row v7-mt">
            <span className="v7-tag">{data.dates_count} date{data.dates_count === 1 ? "" : "s"}</span>
            {data.organizer_name && <span className="v7-small v7-mu">Hosted by {data.organizer_name}</span>}
          </div>
        </div>
      </section>

      <section className="v7-mt" style={{ marginTop: 24 }}>
        <div className="v7-between" style={{ marginBottom: 12 }}>
          <h2 style={{ fontSize: 26 }}>Upcoming dates</h2>
          <span className="v7-small v7-mu">{data.upcoming?.length || 0} coming up</span>
        </div>
        {data.upcoming?.length ? (
          <div className="v7-grid">{data.upcoming.map(renderCard)}</div>
        ) : (
          <div className="v7-empty">
            <h3 style={{ fontSize: 22, marginBottom: 6 }}>No upcoming dates</h3>
            <p className="v7-small v7-mu">New dates will be added here when the organiser publishes them.</p>
          </div>
        )}
      </section>

      {data.past?.length > 0 && (
        <section className="v7-mt" style={{ marginTop: 28 }}>
          <h2 style={{ fontSize: 22, marginBottom: 12 }}>Past dates</h2>
          <div className="v7-grid">
            {data.past.slice(0, 8).map((item: any) => (
              <article key={item.id} className="v7-card tight">
                <span className="v7-tag">{formatConferenceDate(item.start_time)}</span>
                <h3 style={{ fontSize: 18, marginTop: 8 }}>{item.title}</h3>
                <p className="v7-small v7-mu">{item.venue_name || "Venue"}</p>
                <Link className="lk v7-small" href={`/e/${item.slug}`}>Open date</Link>
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
