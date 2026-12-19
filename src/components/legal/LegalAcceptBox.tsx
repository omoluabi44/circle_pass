"use client";

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";

const LEGAL_VERSION = "2026-12";

export function LegalAcceptBox({
  document,
  documentLabel,
  contextLabel,
}: {
  document: "terms" | "privacy" | "ambassador_terms" | "promoter_terms";
  documentLabel: string;
  contextLabel?: string;
}) {
  const { data: session } = useSession();
  const [email, setEmail] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreed || loading) return;
    const finalEmail = (session?.user?.email || email).trim().toLowerCase();
    if (!finalEmail || !finalEmail.includes("@")) {
      setMessage({ ok: false, text: "Enter the email address on your CirclePass account." });
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch(`${API_URL}/legal/accept/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          document,
          email: finalEmail,
          version: LEGAL_VERSION,
          context: contextLabel || "legal_page",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ ok: false, text: data.detail || "Could not record your acceptance. Try again." });
        return;
      }
      setMessage({
        ok: true,
        text: `Recorded: ${finalEmail} accepted ${documentLabel} (version ${LEGAL_VERSION}).`,
      });
      setAgreed(false);
    } catch {
      setMessage({ ok: false, text: "Can't reach CirclePass right now. Check your connection." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="rounded-2xl border border-border bg-card p-6 space-y-4">
      <h2 className="text-lg font-bold text-foreground">Accept {documentLabel}</h2>
      <p className="text-sm text-muted-foreground">
        Your acceptance is recorded with the document version and date.
      </p>
      {!session?.user && (
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
            Email address
          </label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            placeholder="you@example.com"
            className="w-full sm:max-w-sm px-4 py-2.5 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
      )}
      {session?.user?.email && (
        <p className="text-sm text-foreground">
          Signed in as <span className="font-semibold">{session.user.email}</span>
        </p>
      )}
      <label className="flex items-start gap-2.5 text-sm text-muted-foreground cursor-pointer">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="mt-0.5 w-4 h-4 accent-primary"
        />
        <span>
          I have read and agree to the {documentLabel} (version {LEGAL_VERSION}).
        </span>
      </label>
      {message && (
        <div
          className={`p-3 rounded-xl text-sm flex items-start gap-2 border ${
            message.ok
              ? "bg-success/10 text-success border-success/30"
              : "bg-destructive/10 text-destructive border-destructive/30"
          }`}
        >
          {message.ok && <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}
      <button
        type="submit"
        disabled={!agreed || loading}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 disabled:opacity-50"
      >
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
        Record acceptance
      </button>
    </form>
  );
}
