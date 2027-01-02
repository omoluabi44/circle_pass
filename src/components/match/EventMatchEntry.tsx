"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { conferenceApi } from "@/lib/conference";

export function EventMatchEntry({ slug }: { slug: string }) {
  const [status, setStatus] = useState<any>(null);

  useEffect(() => {
    let on = true;
    (async () => {
      const res = await conferenceApi(`/match/events/${encodeURIComponent(slug)}/status/`);
      if (on && res.ok && res.data?.enabled) setStatus(res.data);
    })();
    return () => { on = false; };
  }, [slug]);

  if (!status) return null;
  const count = Number(status.participant_count || 0);

  return (
    <div className="blk">
      <div className="bx tin row wrap" style={{ padding: 18, gap: 14 }}>
        <span className="gr">
          <strong>Circle Match is on for this event</strong>
          <p className="mu sm mt4">
            {status.joined
              ? `You are in. ${count} ${count === 1 ? "person wants" : "people want"} to meet others here.`
              : `Meet people going to the same event. ${count ? `${count} ${count === 1 ? "person has" : "people have"} joined.` : "Be the first to join."}`}
          </p>
          <p className="mu sm mt4">Only ticket holders can join. You connect only when both say yes.</p>
        </span>
        <Link className="bt s" href={`/match/events/${encodeURIComponent(slug)}`}>
          {status.joined ? "Open Circle Match" : "Join Circle Match"}
        </Link>
      </div>
    </div>
  );
}
