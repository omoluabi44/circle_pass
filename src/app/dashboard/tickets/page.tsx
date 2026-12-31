"use client";

import { useState, useEffect } from "react";
import { formatLagosDate, formatLagosTime } from "@/lib/time";
import { Ticket, MapPin, Calendar, Clock, ArrowRight, Loader2, Image as ImageIcon, Mail } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatTicketTypeLabel } from "@/lib/tickets";

export default function MyTicketsPage() {
  const { data: session } = useSession();
  const [activeTab, setActiveTab] = useState<"upcoming" | "past">("upcoming");
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [resendingOrder, setResendingOrder] = useState<string | null>(null);
  const [resendInfo, setResendInfo] = useState<Record<string, { ok: boolean; text: string }>>({});

  useEffect(() => {
    const fetchTickets = async () => {
      const token = (session as any)?.accessToken;
      if (!token) {
        setLoading(false);
        return;
      }

      try {
        const res = await fetch(`${API_URL}/tickets/`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          const results = data.results || data;
          
          // Map to match frontend format and determine past vs upcoming
          const now = new Date();
          const mapped = results.map((t: any) => {
            const startDate = new Date(t.event_start_time);
            const endDate = t.event_end_time ? new Date(t.event_end_time) : startDate;
            const isLive = startDate <= now && now < endDate;
            return {
              id: t.id,
              orderId: t.order_id ?? t.id,
              title: t.event_title,
              date: formatLagosDate(startDate),
              time: `${formatLagosTime(startDate)} WAT`,
              venue: t.event_venue || "Online",
              type: formatTicketTypeLabel(t.ticket_type_tier, t.ticket_type_name),
              attendeeName: t.attendee_name || "",
              status: t.status,
              image: t.event_image,
              isPast: endDate < now,
              isLive,
              eventStart: t.event_start_time,
              qr_token: t.qr_token
            };
          });
          setTickets(mapped);
        }
      } catch (error) {
        console.error("Failed to fetch tickets", error);
      } finally {
        setLoading(false);
      }
    };
    if (session) fetchTickets();
  }, [session]);

  const handleResendOrder = async (orderId: string) => {
    const token = (session as any)?.accessToken;
    if (!token || resendingOrder) return;
    setResendingOrder(orderId);
    try {
      const res = await fetch(`${API_URL}/tickets/resend-order/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ order_id: orderId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResendInfo(prev => ({ ...prev, [orderId]: { ok: false, text: data.detail || "Could not resend the ticket. Try again in a minute." } }));
      } else {
        setResendInfo(prev => ({ ...prev, [orderId]: { ok: true, text: data.detail || "Ticket email resent." } }));
      }
    } catch {
      setResendInfo(prev => ({ ...prev, [orderId]: { ok: false, text: "Can't reach CirclePass right now. Check your connection." } }));
    } finally {
      setResendingOrder(null);
    }
  };

  const displayedTickets = tickets
    .filter(t => activeTab === "upcoming" ? !t.isPast : t.isPast)
    .sort((a: any, b: any) => {
      if (activeTab === "past") return 0;
      if (Boolean(a.isLive) !== Boolean(b.isLive)) return a.isLive ? -1 : 1;
      return new Date(a.eventStart || 0).getTime() - new Date(b.eventStart || 0).getTime();
    });

  // Group tickets from the same order so a group purchase shows as one card.
  const groupedOrders: Array<{ key: string; tickets: any[] }> = [];
  const orderIndex = new Map<string, number>();
  for (const ticket of displayedTickets) {
    const key = String(ticket.orderId);
    if (!orderIndex.has(key)) {
      orderIndex.set(key, groupedOrders.length);
      groupedOrders.push({ key, tickets: [] });
    }
    groupedOrders[orderIndex.get(key)!].tickets.push(ticket);
  }

  return (
    <div className="p-4 md:p-8 max-w-5xl mx-auto space-y-8">
      <header>
        <h1 className="text-3xl font-extrabold text-foreground tracking-tight pt-4 md:pt-0">My Tickets</h1>
        <p className="text-muted-foreground mt-2 font-medium">Access your purchased passes.</p>
      </header>

      {/* Tabs */}
      <div className="flex items-center gap-4 border-b border-border">
        <button
          onClick={() => setActiveTab("upcoming")}
          className={`pb-3 text-sm font-bold border-b-2 transition-colors ${
            activeTab === "upcoming" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Upcoming Events
        </button>
        <button
          onClick={() => setActiveTab("past")}
          className={`pb-3 text-sm font-bold border-b-2 transition-colors ${
            activeTab === "past" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Past Events
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center items-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : displayedTickets.length === 0 ? (
        <div className="bg-background border border-border rounded-3xl p-12 text-center flex flex-col items-center">
          <div className="w-20 h-20 bg-primary/10 rounded-full flex items-center justify-center text-primary mb-6">
            <Ticket className="w-10 h-10" />
          </div>
          <h2 className="text-2xl font-bold text-foreground mb-2">
            No {activeTab === "upcoming" ? "upcoming" : "past"} tickets
          </h2>
          <p className="text-muted-foreground mb-8">
            You don't have any tickets for {activeTab === "upcoming" ? "upcoming" : "past"} events right now.
          </p>
          <Link href="/events" className="bg-primary text-primary-foreground font-bold px-6 py-3 rounded-full hover:bg-primary/90 transition-colors">
            Explore Events
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {groupedOrders.map(({ key, tickets: orderTickets }) => {
            const first = orderTickets[0];
            const qty = orderTickets.length;
            return (
              <div key={key} className="bg-background border border-border rounded-2xl overflow-hidden shadow-sm flex flex-col hover:border-border/80 transition-colors">
                <div className="h-32 w-full relative bg-secondary/50 flex items-center justify-center">
                  {first.image ? (
                    <Image src={first.image} alt={first.title} fill className="object-cover" />
                  ) : (
                    <ImageIcon className="w-10 h-10 text-muted-foreground/30" />
                  )}
                  <div className="absolute top-3 left-3 bg-background/90 backdrop-blur-sm px-3 py-1.5 rounded-lg border border-border/50 text-xs font-bold text-foreground">
                    {first.date}
                  </div>
                  {first.isLive && (
                    <div className="absolute top-3 right-3 bg-success text-white text-[10px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1.5 tracking-wide">
                      <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                      HAPPENING NOW
                    </div>
                  )}
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex justify-between items-start gap-2 mb-2">
                    <h3 className="font-bold text-foreground text-lg line-clamp-1 flex-1">
                      {first.title}
                      <span className="text-primary"> · {qty} {qty === 1 ? "ticket" : "tickets"}</span>
                    </h3>
                  </div>

                  <div className="space-y-2 mb-4">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground font-medium">
                      <Clock className="w-4 h-4 shrink-0" />
                      <span>{first.time}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground font-medium">
                      <MapPin className="w-4 h-4 shrink-0" />
                      <span className="line-clamp-1">{first.venue}</span>
                    </div>
                  </div>

                  <div className="space-y-2 mb-5 flex-1">
                    {orderTickets.map((ticket) => (
                      <div key={ticket.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-secondary/30 px-3 py-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-4 h-4 rounded bg-secondary flex items-center justify-center shrink-0">
                            <Ticket className="w-2.5 h-2.5" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-foreground text-sm truncate">{ticket.type}</p>
                            {ticket.attendeeName && (
                              <p className="text-xs text-muted-foreground truncate">{ticket.attendeeName}</p>
                            )}
                          </div>
                        </div>
                        <span className={`text-[11px] font-bold px-2 py-1 rounded-full whitespace-nowrap ${
                          ticket.status === 'ACTIVE' || ticket.status === 'ISSUED'
                          ? 'bg-success/10 text-success'
                          : ticket.status === 'USED'
                          ? 'bg-secondary text-muted-foreground'
                          : 'bg-primary/10 text-primary'
                        }`}>
                          {ticket.status === "ACTIVE" ? "VALID" : ticket.status}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    {orderTickets.map((ticket) => (
                      <Link
                        key={ticket.id}
                        href={`/dashboard/tickets/${ticket.qr_token || ticket.id}`}
                        className="w-full flex items-center justify-between bg-secondary hover:bg-secondary/80 text-foreground px-4 py-3 rounded-xl font-bold transition-colors"
                      >
                        <span className="truncate">View Pass · {ticket.type}</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </Link>
                    ))}
                    <button
                      type="button"
                      onClick={() => handleResendOrder(key)}
                      disabled={resendingOrder === key}
                      className="w-full flex items-center justify-center gap-2 border border-border bg-background hover:bg-secondary text-foreground px-4 py-2.5 rounded-xl font-bold text-sm transition-colors disabled:opacity-60"
                    >
                      {resendingOrder === key ? (
                        <><Loader2 className="w-4 h-4 animate-spin" /> Sending...</>
                      ) : (
                        <><Mail className="w-4 h-4" /> Resend ticket</>
                      )}
                    </button>
                    {resendInfo[key] && (
                      <p className={`text-xs px-1 ${resendInfo[key].ok ? "text-muted-foreground" : "text-destructive"}`}>
                        {resendInfo[key].text}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
