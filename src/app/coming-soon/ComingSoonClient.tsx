"use client";

import { useState } from "react";
import Link from "next/link";
import { API_URL } from "@/lib/api/config";

export function ComingSoonClient() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!email || !email.includes("@")) {
      setStatus("error");
      setMessage("Enter your email address.");
      return;
    }
    setStatus("loading");
    setMessage("");
    try {
      const res = await fetch(`${API_URL}/newsletter/subscribe/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, source_page: "/coming-soon" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus("error");
        setMessage(data.error || data.message || "Could not save your email. Try again.");
        return;
      }
      setStatus("success");
      setMessage(data.message || "You're on the list. We will tell you the day voting opens.");
      setEmail("");
    } catch {
      setStatus("error");
      setMessage("Can't reach CirclePass right now. Check your connection.");
    }
  };

  return (
    <main tabIndex={-1} className="pgin">
      <div className="w c pg27b">
        <span className="ic27">
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 13v6a1.500 1.500 0 0 0 1.500 1.500h13A1.500 1.500 0 0 0 20 19v-6M8.500 9l3 3 5.500-6.500" />
            <path d="M4 13h16" />
          </svg>
        </span>
        <h1 className="mt16">Voting is coming</h1>
        <p className="lead mt8">Awards, contests, polls &amp; nominations. Leave your email, and we tell you the day it opens.</p>
        {status === "success" ? (
          <p className="mt24" role="status" style={{ color: "var(--ok)", fontWeight: 600 }}>{message}</p>
        ) : (
          <form className="nl27 mt24" onSubmit={submit} noValidate>
            <input
              className="in"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@email.com"
              aria-label="Your email"
              required
            />
            <button type="submit" className="bt" disabled={status === "loading"}>
              {status === "loading" ? "Sending…" : "Tell me"}
            </button>
          </form>
        )}
        {status === "error" && <p className="sm mt12" role="alert" style={{ color: "var(--no)" }}>{message}</p>}
        <div className="mt24">
          <Link className="lk" href="/events">Browse events in the meantime</Link>
        </div>
      </div>
    </main>
  );
}
