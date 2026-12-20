"use client";

import { Suspense, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Loader2, Ticket, AlertCircle } from "lucide-react";
import { API_URL } from "@/lib/api/config";
import { useSession } from "@/context/AuthContext";

type Result = {
  status: string;
  already_checked_in?: boolean;
  detail: string;
  attendee_name?: string;
  ticket_tier?: string;
  event_title?: string;
  checked_in_at?: string;
};

function SelfCheckInInner() {
  const params = useParams();
  const searchParams = useSearchParams();
  const eventId = params?.eventId as string;
  const qrToken = searchParams.get("t") || "";
  const { data: session } = useSession();
  const [email, setEmail] = useState((session as any)?.user?.email || "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/check-in/self/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_id: Number(eventId), token: qrToken, email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Check-in failed. Please ask an usher for help.");
      setResult(data);
    } catch (err: any) {
      setError(err.message || "Check-in failed. Please ask an usher for help.");
    } finally {
      setSubmitting(false);
    }
  };

  if (result && (result.status === "Valid" || result.status === "Already Used")) {
    return (
      <main className="min-h-screen bg-background flex flex-col items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-card border border-success/30 rounded-3xl p-8 text-center shadow-sm">
          <div className="mx-auto w-16 h-16 rounded-full bg-success/10 flex items-center justify-center mb-4">
            <CheckCircle2 className="w-9 h-9 text-success" />
          </div>
          <h1 className="text-2xl font-extrabold text-foreground">
            {result.already_checked_in ? "You're already checked in" : "You're checked in"}
          </h1>
          <p className="text-sm text-muted-foreground mt-2">{result.detail}</p>
          {result.event_title && (
            <p className="mt-5 font-bold text-foreground">{result.event_title}</p>
          )}
          {result.attendee_name && (
            <p className="text-sm text-muted-foreground mt-1">
              {result.attendee_name}{result.ticket_tier ? ` · ${String(result.ticket_tier).toUpperCase()}` : ""}
            </p>
          )}
          {result.checked_in_at && (
            <p className="text-xs text-muted-foreground mt-2">Checked in at {result.checked_in_at}</p>
          )}
          <Link
            href="/dashboard/tickets"
            className="inline-flex items-center gap-2 mt-7 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 transition"
          >
            <Ticket className="w-4 h-4" /> My Tickets
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-card border border-border rounded-3xl p-7 shadow-sm">
        <div className="mx-auto w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mb-4">
          <Ticket className="w-7 h-7 text-primary" />
        </div>
        <h1 className="text-2xl font-extrabold text-foreground text-center">Self Check-In</h1>
        <p className="text-sm text-muted-foreground text-center mt-2">
          Enter the email address you used to get your ticket. We&apos;ll check you in straight away.
        </p>
        {!session && (
          <p className="text-xs text-center text-muted-foreground mt-2">
            You can also <Link href="/login" className="text-primary font-bold hover:underline">log in</Link> and come back to this page.
          </p>
        )}
        <form onSubmit={submit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">Ticket email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-4 py-3 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-destructive/10 text-destructive text-sm">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {error}
            </div>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-primary text-primary-foreground font-bold text-sm hover:bg-primary/90 transition disabled:opacity-60"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            Check me in
          </button>
        </form>
      </div>
    </main>
  );
}

export default function SelfCheckInPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>}>
      <SelfCheckInInner />
    </Suspense>
  );
}
