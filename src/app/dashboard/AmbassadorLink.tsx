"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";

export default function AmbassadorLink() {
  const { data: session } = useSession();
  const [status, setStatus] = useState<string>("");

  useEffect(() => {
    const token = (session as any)?.accessToken;
    if (!token) return;
    fetch(`${API_URL}/ambassadors/me/`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setStatus(String(data?.status || "")))
      .catch(() => {});
  }, [session]);

  if (!status || status === "NONE") return null;
  return (
    <Link href="/ambassador">
      <span className="gr">
        <h4>Ambassador page</h4>
        <p className="mu sm">
          {status === "APPROVED"
            ? "Your link, organisers and earnings"
            : status === "PENDING"
              ? "Your application is waiting for review"
              : "Your ambassador application"}
        </p>
      </span>
      <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
    </Link>
  );
}
