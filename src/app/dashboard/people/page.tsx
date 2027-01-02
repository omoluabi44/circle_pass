"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { conferenceApi, formatConferenceDateTime, errorMessage } from "@/lib/conference";

export default function YourPeoplePage() {
  const { data: session, status } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (status === "loading") return;
    if (!token) { setLoading(false); return; }
    let on = true;
    (async () => {
      setLoading(true);
      const res = await conferenceApi("/match/people/", {}, token);
      if (!on) return;
      if (!res.ok) setError(errorMessage(res.data, "Could not load your people."));
      else { setData(res.data); setError(""); }
      setLoading(false);
    })();
    return () => { on = false; };
  }, [status, token]);

  const groups = useMemo(() => {
    const map = new Map<string, { slug: string; title: string; people: any[] }>();
    for (const person of (data?.people || []) as any[]) {
      const key = `${person.event_id}:${person.event_slug}`;
      if (!map.has(key)) map.set(key, { slug: person.event_slug, title: person.event_title || "Event", people: [] });
      map.get(key)!.people.push(person);
    }
    return Array.from(map.values());
  }, [data]);

  if (status === "loading" || loading) {
    return <p className="mu c" style={{ padding: 50 }}>Loading your people…</p>;
  }
  if (!token) {
    return (
      <div className="bx tin c" style={{ padding: 44 }}>
        <h3>Sign in to see your people</h3>
        <p className="mu mt8">People you met or connected with through Circle Match show here.</p>
        <Link className="bt mt16" href={`/login?callbackUrl=${encodeURIComponent("/dashboard/people")}`}>Sign in</Link>
      </div>
    );
  }
  if (error) {
    return (
      <div className="bx tin c" style={{ padding: 44 }}>
        <h3>We could not load your people right now.</h3>
        <p className="mu mt8">{error}</p>
        <button type="button" className="bt mt16" onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  }

  return (
    <>
      <div className="row sb wrap" style={{ gap: 12 }}>
        <div>
          <h1>Your people</h1>
          <p className="mu mt4">Everybody you met through Circle Match, grouped by event.</p>
        </div>
        <Link className="bt s" href="/events">Find events</Link>
      </div>

      {groups.length === 0 ? (
        <div className="bx tin c mt32" style={{ padding: 40 }}>
          <h3>You have not met anyone through Circle Match yet.</h3>
          <p className="mu mt8">When you and another ticket holder both say yes and meet, they appear here.</p>
          <Link className="bt mt16" href="/events">Browse events</Link>
        </div>
      ) : (
        <div className="mt32" style={{ display: "grid", gap: 28 }}>
          {groups.map((group) => (
            <section key={group.slug}>
              <div className="row sb wrap" style={{ gap: 10, marginBottom: 10 }}>
                <h2 style={{ fontSize: 22 }}>{group.title}</h2>
                <div className="row wrap" style={{ gap: 8 }}>
                  <Link className="bt w2 s" href={`/match/events/${group.slug}?code=1`}>My code</Link>
                  <Link className="bt w2 s" href={`/e/${group.slug}`}>Open event</Link>
                </div>
              </div>
              <div className="ls">
                {group.people.map((person) => (
                  <div key={`${person.event_id}-${person.connection_id}`}>
                    <span className="gr">
                      <h4>
                        {person.full_name || person.name}
                        {person.level ? <span className="tag grey" style={{ marginLeft: 8 }}>{person.level}</span> : null}
                      </h4>
                      <p className="mu sm">
                        {person.met_at ? `Met ${formatConferenceDateTime(person.met_at)}` : "Connected"}
                      </p>
                    </span>
                    <Link className="bt s" href={`/match/events/${person.event_slug}?chat=${person.connection_id}`}>Message</Link>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
