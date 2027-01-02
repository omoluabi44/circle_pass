"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { conferenceApi } from "@/lib/conference";

export function ScoreNavLink({ className, role, onClick }: { className?: string; role?: string; onClick?: () => void }) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let on = true;
    (async () => {
      const res = await conferenceApi("/match/config/");
      if (on) setEnabled(Boolean(res.ok && res.data?.score_enabled));
    })();
    return () => { on = false; };
  }, []);
  if (!enabled) return null;
  return <Link href="/dashboard?score=1" role={role} className={className} onClick={onClick}>Circle Score</Link>;
}
