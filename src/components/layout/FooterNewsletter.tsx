"use client";

import { useState } from "react";
import { API_URL } from "@/lib/api/config";

export function FooterNewsletter() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
        body: JSON.stringify({
          email,
          source_page: typeof window !== "undefined" ? window.location.pathname : "/",
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setStatus("success");
        setMessage(data.message || "You're on the list.");
        setEmail("");
      } else {
        setStatus("error");
        setMessage(data.error || data.message || "Could not subscribe. Try again.");
      }
    } catch {
      setStatus("error");
      setMessage("Can't reach CirclePass right now. Check your connection.");
    }
  };

  if (status === "success") {
    return (
      <p className="cp-newsletter mt-3 !block px-5 py-4 text-sm font-semibold text-white" role="status">
        {message}
      </p>
    );
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="cp-newsletter mt-3" noValidate>
        <input
          type="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (status === "error") setStatus("idle");
          }}
          placeholder="Enter email"
          aria-label="Your email"
          required
          disabled={status === "loading"}
        />
        <button type="submit" className="cp-btn cp-btn-white cp-btn-sm" disabled={status === "loading"}>
          {status === "loading" ? "Wait…" : "Subscribe"}
        </button>
      </form>
      {status === "error" && message && (
        <p className="mt-2 text-sm font-medium text-white" role="alert">
          {message}
        </p>
      )}
    </>
  );
}
