"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { WHATSAPP_URL } from "@/lib/constants";
import toast from "react-hot-toast";

export default function SupportPage() {
  const { data: session } = useSession();
  const [issueType, setIssueType] = useState("Payout Issue");
  const [relatedEvent, setRelatedEvent] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [events, setEvents] = useState<any[]>([]);

  useEffect(() => {
    if (!session?.accessToken) return;
    fetch(`${API_URL}/events/`, { headers: { Authorization: `Bearer ${session.accessToken}` } })
      .then((res) => res.json())
      .then((data) => setEvents(Array.isArray(data) ? data : (data.results || [])))
      .catch(() => {});
  }, [session]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) { toast.error("Please describe your issue."); return; }
    setLoading(true);
    try {
      if (!session?.accessToken) throw new Error("Not authenticated");
      const res = await fetch(`${API_URL}/support-tickets/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.accessToken}` },
        body: JSON.stringify({ issue_type: issueType, related_event: relatedEvent || null, description }),
      });
      if (!res.ok) throw new Error("Failed");
      toast.success("Support ticket submitted. We'll get back to you shortly.");
      setDescription(""); setRelatedEvent(""); setIssueType("Payout Issue");
    } catch {
      toast.error("Failed to submit ticket. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div>
        <h1>Support</h1>
        <p className="mu mt4">We&apos;re here to help you succeed.</p>
      </div>

      <div className="g2 st mt24">
        <div className="bx">
          <h3>WhatsApp support</h3>
          <p className="mu sm mt8">Get help from our organiser support team. Monday to Saturday, 9am to 9pm.</p>
          <a className="bt s mt16" href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a>
        </div>
        <div className="bx">
          <h3>Guides &amp; answers</h3>
          <p className="mu sm mt8">Read guides for setting up events, scanning tickets, withdrawals and more.</p>
          <Link className="bt w2 s mt16" href="/help">Open Help</Link>
        </div>
      </div>

      <form className="bx mt24" onSubmit={handleSubmit}>
        <h2>Report an issue</h2>
        <div className="g2 st mt16">
          <label className="f">
            <span>Issue type</span>
            <select className="in" value={issueType} onChange={(e) => setIssueType(e.target.value)}>
              <option>Payout Issue</option>
              <option>Ticket Scanning Problem</option>
              <option>Event Setup</option>
              <option>Other</option>
            </select>
          </label>
          <label className="f">
            <span>Related event (optional)</span>
            <select className="in" value={relatedEvent} onChange={(e) => setRelatedEvent(e.target.value)}>
              <option value="">Select an event…</option>
              {events.map((event: any) => <option key={event.id} value={event.id}>{event.title}</option>)}
            </select>
          </label>
        </div>
        <label className="f mt16">
          <span>What happened?</span>
          <textarea className="in" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the issue in detail…" required />
        </label>
        <button type="submit" className="bt mt16" disabled={loading}>{loading ? "Sending…" : "Submit ticket"}</button>
      </form>
    </>
  );
}
