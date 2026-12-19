"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Download, Search, CheckCircle2, XCircle, Loader2, CalendarDays, ShoppingBag } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatLagosDateTime, formatNairaFromKobo } from "@/lib/time";

type Contact = {
  id: number;
  name: string;
  email: string;
  phone?: string;
  event_id: number;
  event_title: string;
  event_slug?: string;
  order_id?: number;
  order_reference?: string;
  ticket_type: string;
  purchase_date: string;
  status: string;
  checked_in_at?: string | null;
};

type EventOption = {
  id: number;
  title: string;
  slug?: string;
  status?: string;
  start_time?: string;
  tickets_sold: number;
  checked_in: number;
  tiers?: { id: number; name: string; tier?: string }[];
};

type OrderRow = {
  id: number;
  order_number: string;
  reference: string;
  event_id: number;
  event_title: string;
  buyer_name: string;
  buyer_email: string;
  buyer_phone: string;
  tier: string;
  quantity: number;
  subtotal: number;
  discount_amount: number;
  fee_amount: number;
  total_amount: number;
  promo_code: string;
  created_at: string;
  checked_in: boolean;
  checkin_status: string;
};

export default function AttendeesDashboard() {
  const { data: session } = useSession();
  const [activeTab, setActiveTab] = useState<"attendees" | "orders" | "followers">("attendees");
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [followers, setFollowers] = useState<any[]>([]);
  const [events, setEvents] = useState<EventOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [eventFilter, setEventFilter] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Audience -> Orders tab
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersHasMore, setOrdersHasMore] = useState(false);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersLoadingMore, setOrdersLoadingMore] = useState(false);
  const [orderEventFilter, setOrderEventFilter] = useState("");
  const [orderTierFilter, setOrderTierFilter] = useState("");
  const [orderFeedback, setOrderFeedback] = useState("");

  const accessToken = (session as any)?.accessToken as string | undefined;

  // Every event this organizer has hosted, for the event picker.
  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;

    const fetchEvents = async () => {
      try {
        const res = await fetch(`${API_URL}/organizer/contacts/events/`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setEvents(Array.isArray(data) ? data : data.results || []);
      } catch (err) {
        console.error("Failed to fetch events", err);
      }
    };

    fetchEvents();
    return () => {
      cancelled = true;
    };
  }, [accessToken]);

  useEffect(() => {
    if (activeTab !== "orders" || !accessToken) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setOrdersLoading(true);
        setError(null);
        const url = new URL(`${API_URL}/organizer/orders/`);
        if (search) url.searchParams.set("search", search);
        if (orderEventFilter) url.searchParams.set("event_id", orderEventFilter);
        if (orderTierFilter) url.searchParams.set("tier", orderTierFilter);
        url.searchParams.set("page", "1");
        const res = await fetch(url.toString(), {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
        });
        if (!res.ok) throw new Error("Failed to load orders");
        const data = await res.json();
        if (cancelled) return;
        setOrders(Array.isArray(data.results) ? data.results : []);
        setOrdersTotal(data.count || 0);
        setOrdersPage(data.page || 1);
        setOrdersHasMore(Boolean(data.has_more));
      } catch (err: any) {
        if (!cancelled) setError(err.message || "Failed to load orders");
      } finally {
        if (!cancelled) setOrdersLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeTab, accessToken, search, orderEventFilter, orderTierFilter]);

  const loadMoreOrders = async () => {
    if (!accessToken || ordersLoadingMore || !ordersHasMore) return;
    setOrdersLoadingMore(true);
    try {
      const url = new URL(`${API_URL}/organizer/orders/`);
      if (search) url.searchParams.set("search", search);
      if (orderEventFilter) url.searchParams.set("event_id", orderEventFilter);
      if (orderTierFilter) url.searchParams.set("tier", orderTierFilter);
      url.searchParams.set("page", String(ordersPage + 1));
      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed to load more orders");
      const data = await res.json();
      setOrders((prev) => [...prev, ...(Array.isArray(data.results) ? data.results : [])]);
      setOrdersPage(data.page || ordersPage + 1);
      setOrdersHasMore(Boolean(data.has_more));
      setOrdersTotal(data.count || ordersTotal);
    } catch (err: any) {
      setError(err.message || "Failed to load more orders");
    } finally {
      setOrdersLoadingMore(false);
    }
  };

  const downloadOrdersCsv = async () => {
    if (!accessToken) return;
    try {
      setOrderFeedback("Preparing CSV...");
      const url = new URL(`${API_URL}/organizer/orders/`);
      if (search) url.searchParams.set("search", search);
      if (orderEventFilter) url.searchParams.set("event_id", orderEventFilter);
      if (orderTierFilter) url.searchParams.set("tier", orderTierFilter);
      url.searchParams.set("export", "csv");
      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Could not download orders");
      const blob = await res.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `circlepass_orders_${new Date().getTime()}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
      setOrderFeedback("");
    } catch (err: any) {
      setOrderFeedback(err.message || "Could not download orders");
    }
  };

  useEffect(() => {
    const fetchContacts = async () => {
      if (!accessToken) return;
      if (activeTab === "orders") return;

      try {
        setLoading(true);
        setError(null);
        if (activeTab === "attendees") {
          const url = new URL(`${API_URL}/organizer/contacts/`);
          if (search) url.searchParams.append("search", search);
          if (eventFilter) url.searchParams.append("event_id", eventFilter);
          if (filterStatus) url.searchParams.append("status", filterStatus);

          const res = await fetch(url.toString(), {
            headers: { 'Authorization': `Bearer ${accessToken}` },
            cache: "no-store",
          });

          if (!res.ok) throw new Error("Failed to load attendees");
          const data = await res.json();
          setContacts(data.results || data);
        } else {
          const url = new URL(`${API_URL}/organizer/followers/`);
          if (search) url.searchParams.append("search", search);

          const res = await fetch(url.toString(), {
            headers: { 'Authorization': `Bearer ${accessToken}` },
            cache: "no-store",
          });

          if (!res.ok) throw new Error("Failed to load followers");
          const data = await res.json();
          setFollowers(data.results || data);
        }
      } catch (err: any) {
        console.error("Failed to fetch data", err);
        setError(err.message || "Failed to load data. Please try again.");
      } finally {
        setLoading(false);
      }
    };

    if (session) {
      const delay = setTimeout(fetchContacts, 300);
      return () => clearTimeout(delay);
    }
  }, [accessToken, search, activeTab, eventFilter, filterStatus]);

  const selectedEvent = events.find((event) => String(event.id) === eventFilter);
  const selectedOrderEvent = events.find((event) => String(event.id) === orderEventFilter);
  const orderTierOptions = selectedOrderEvent?.tiers?.length
    ? selectedOrderEvent.tiers
    : Array.from(
        new Map(
          events.flatMap((event) => event.tiers || []).map((tier) => [tier.id, tier]),
        ).values(),
      );

  const handleExport = () => {
    if (activeTab === "orders") {
      downloadOrdersCsv();
      return;
    }
    // Generate simple CSV
    if (activeTab === "attendees") {
      if (contacts.length === 0) return;
      const header = "Name,Email,Phone,Event,Ticket Type,Purchase Date,Check-in Date,Status,Order ID\n";
      const rows = contacts.map(c =>
        [
          c.name,
          c.email,
          c.phone || "",
          c.event_title,
          c.ticket_type,
          new Date(c.purchase_date).toLocaleDateString(),
          c.checked_in_at ? new Date(c.checked_in_at).toLocaleDateString() : "",
          c.status === "USED" ? "Checked In" : "Not Checked In",
          c.order_reference || c.order_id || "",
        ].map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")
      ).join("\n");
      downloadCsv(header + rows, selectedEvent?.slug || "attendees");
    } else {
      if (followers.length === 0) return;
      const header = "Name,Email,Followed Date\n";
      const rows = followers.map(c =>
        `"${c.name}","${c.email}","${new Date(c.followed_at).toLocaleDateString()}"`
      ).join("\n");
      downloadCsv(header + rows, "followers");
    }
  };

  const downloadCsv = (csvContent: string, prefix: string) => {
    const blob = new Blob([csvContent], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `circlepass_${prefix}_${new Date().getTime()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-8 max-w-6xl mx-auto flex flex-col min-h-screen">
      <header className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Audience</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Every ticket sold across all your events, in one place.
          </p>
        </div>
        <button onClick={handleExport} className="flex items-center gap-2 bg-secondary hover:bg-secondary/80 text-foreground border border-border px-5 py-2.5 rounded-lg font-medium transition-colors">
          <Download className="w-5 h-5" />
          {activeTab === "orders" ? "Download CSV" : "Export CSV"}
        </button>
      </header>

      <div className="flex gap-4 mb-6">
        <button
          onClick={() => setActiveTab("attendees")}
          className={`px-6 py-2.5 rounded-full font-bold transition-all ${
            activeTab === "attendees"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-secondary text-muted-foreground hover:bg-secondary/80 hover:text-foreground"
          }`}
        >
          Attendees
        </button>
        <button
          onClick={() => setActiveTab("orders")}
          className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-full font-bold transition-all ${
            activeTab === "orders"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-secondary text-muted-foreground hover:bg-secondary/80 hover:text-foreground"
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          Orders
        </button>
        <button
          onClick={() => setActiveTab("followers")}
          className={`px-6 py-2.5 rounded-full font-bold transition-all ${
            activeTab === "followers"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-secondary text-muted-foreground hover:bg-secondary/80 hover:text-foreground"
          }`}
        >
          Followers
        </button>
      </div>

      <div className="bg-background border border-border rounded-xl shadow-sm flex flex-col flex-1 mb-8 overflow-hidden">
        <div className="p-4 border-b border-border flex flex-col md:flex-row gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search by name, email, phone, order ID or event..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-secondary/50 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>
          {activeTab === "orders" && (
            <>
              <select
                className="w-full md:w-64 bg-secondary/50 border border-border rounded-lg text-sm px-4 py-2 focus:outline-none focus:ring-2 focus:ring-primary/20"
                onChange={(e) => {
                  setOrderEventFilter(e.target.value);
                  setOrderTierFilter("");
                }}
                value={orderEventFilter}
              >
                <option value="">All Events ({events.length})</option>
                {events.map((event) => (
                  <option key={event.id} value={event.id}>
                    {event.title} ({event.tickets_sold})
                  </option>
                ))}
              </select>
              <select
                className="w-full md:w-48 bg-secondary/50 border border-border rounded-lg text-sm px-4 py-2 focus:outline-none focus:ring-2 focus:ring-primary/20"
                onChange={(e) => setOrderTierFilter(e.target.value)}
                value={orderTierFilter}
              >
                <option value="">All Tiers</option>
                {orderTierOptions.map((tier) => (
                  <option key={tier.id} value={tier.id}>
                    {tier.name}
                  </option>
                ))}
              </select>
            </>
          )}
          {activeTab === "attendees" && (
            <>
              <select
                className="w-full md:w-64 bg-secondary/50 border border-border rounded-lg text-sm px-4 py-2 focus:outline-none focus:ring-2 focus:ring-primary/20"
                onChange={(e) => setEventFilter(e.target.value)}
                value={eventFilter}
              >
                <option value="">All Events ({events.length})</option>
                {events.map((event) => (
                  <option key={event.id} value={event.id}>
                    {event.title} ({event.tickets_sold})
                  </option>
                ))}
              </select>
              <select
                className="w-full md:w-48 bg-secondary/50 border border-border rounded-lg text-sm px-4 py-2 focus:outline-none focus:ring-2 focus:ring-primary/20"
                onChange={(e) => setFilterStatus(e.target.value)}
                value={filterStatus}
              >
                <option value="">All Statuses</option>
                <option value="USED">Checked In</option>
                <option value="NOT_USED">Not Checked In</option>
              </select>
            </>
          )}
        </div>

        {error && (
          <div className="px-4 py-3 bg-destructive/10 border-b border-destructive/20 text-destructive text-sm">
            {error}
          </div>
        )}
        {orderFeedback && activeTab === "orders" && (
          <div className="px-4 py-3 bg-secondary border-b border-border text-foreground text-sm">
            {orderFeedback}
          </div>
        )}

        {loading ? (
          <div className="flex-1 flex justify-center items-center p-12">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : activeTab === "attendees" ? (
          contacts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-muted-foreground">
              <Search className="w-12 h-12 text-muted-foreground/30 mb-4" />
              <p className="text-lg font-medium text-foreground">No attendees found</p>
              <p>We couldn't find any attendees matching your criteria.</p>
            </div>
          ) : (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-secondary text-muted-foreground text-sm uppercase tracking-wide">
                    <th className="px-6 py-4 font-semibold whitespace-nowrap">Name / Email</th>
                    <th className="px-6 py-4 font-semibold whitespace-nowrap">Event</th>
                    <th className="px-6 py-4 font-semibold whitespace-nowrap">Ticket Type</th>
                    <th className="px-6 py-4 font-semibold whitespace-nowrap">Purchase Date</th>
                    <th className="px-6 py-4 font-semibold whitespace-nowrap">Check-in Status</th>
                  </tr>
                </thead>
                <tbody className="text-sm divide-y divide-gray-100">
                  {(() => {
                    const groups: Array<{ key: string; tickets: Contact[] }> = [];
                    const index = new Map<string, number>();
                    for (const contact of contacts) {
                      const key = String((contact as any).order_id ?? contact.id);
                      if (!index.has(key)) {
                        index.set(key, groups.length);
                        groups.push({ key, tickets: [] });
                      }
                      groups[index.get(key)!].tickets.push(contact);
                    }
                    return groups.map(({ key, tickets }) => {
                      const first = tickets[0];
                      const qty = tickets.length;
                      const used = tickets.filter((t) => t.status === "USED");
                      const allUsed = used.length === qty;
                      const tierCounts = new Map<string, number>();
                      tickets.forEach((t) => tierCounts.set(t.ticket_type, (tierCounts.get(t.ticket_type) || 0) + 1));
                      return (
                        <tr key={key} className="hover:bg-secondary/50 transition-colors">
                          <td className="px-6 py-4">
                            <p className="font-semibold text-foreground">{first.name || first.email || "Guest"}</p>
                            <p className="text-muted-foreground text-xs mt-0.5">{first.email}</p>
                            {first.phone && (
                              <p className="text-muted-foreground text-xs mt-0.5">{first.phone}</p>
                            )}
                          </td>
                          <td className="px-6 py-4 font-medium text-foreground">
                            <Link
                              href={`/organizer/events/${first.event_id}/attendees`}
                              className="hover:text-primary hover:underline transition-colors"
                            >
                              {first.event_title}
                              <span className="text-primary"> · {qty} {qty === 1 ? "ticket" : "tickets"}</span>
                            </Link>
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex flex-wrap gap-1.5">
                              {Array.from(tierCounts.entries()).map(([tier, count]) => (
                                <span key={tier} className="bg-primary/10 text-primary px-2.5 py-1 rounded-full text-xs font-bold border border-primary/20 whitespace-nowrap">
                                  {count > 1 ? `${count}x ` : ""}{tier}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-muted-foreground whitespace-nowrap">
                            {new Date(first.purchase_date).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos" })}
                          </td>
                          <td className="px-6 py-4">
                            {allUsed ? (
                              <div className="flex flex-col gap-0.5">
                                <span className="flex w-fit items-center gap-1.5 bg-success/10 text-success px-2.5 py-1 rounded-full text-xs font-bold border border-success/20">
                                  <CheckCircle2 className="w-3 h-3" />
                                  {qty > 1 ? `All ${qty} checked in` : "Checked In"}
                                </span>
                                {first.checked_in_at && (
                                  <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                                    <CalendarDays className="w-3 h-3" />
                                    {new Date(first.checked_in_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })}
                                  </span>
                                )}
                              </div>
                            ) : used.length > 0 ? (
                              <span className="flex w-fit items-center gap-1.5 bg-warning/10 text-warning px-2.5 py-1 rounded-full text-xs font-bold border border-warning/20">
                                <CheckCircle2 className="w-3 h-3" />
                                {used.length} of {qty} checked in
                              </span>
                            ) : (
                              <span className="flex w-fit items-center gap-1.5 bg-secondary text-muted-foreground px-2.5 py-1 rounded-full text-xs font-bold border border-border">
                                <XCircle className="w-3 h-3" />
                                Not Checked In
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </table>
            </div>
          )
        ) : activeTab === "orders" ? (
          ordersLoading ? (
            <div className="flex-1 flex justify-center items-center p-12">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : orders.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-muted-foreground">
              <ShoppingBag className="w-12 h-12 text-muted-foreground/30 mb-4" />
              <p className="text-lg font-medium text-foreground">No orders found</p>
              <p>We couldn't find any orders matching your criteria.</p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-secondary text-muted-foreground text-sm uppercase tracking-wide">
                      <th className="px-5 py-4 font-semibold whitespace-nowrap">Date</th>
                      <th className="px-5 py-4 font-semibold whitespace-nowrap">Buyer</th>
                      <th className="px-5 py-4 font-semibold whitespace-nowrap">Event</th>
                      <th className="px-5 py-4 font-semibold whitespace-nowrap">Tier</th>
                      <th className="px-5 py-4 font-semibold whitespace-nowrap">Qty</th>
                      <th className="px-5 py-4 font-semibold whitespace-nowrap">Price Paid</th>
                      <th className="px-5 py-4 font-semibold whitespace-nowrap">Promo Code</th>
                      <th className="px-5 py-4 font-semibold whitespace-nowrap">Check-in Status</th>
                    </tr>
                  </thead>
                  <tbody className="text-sm divide-y divide-gray-100">
                    {orders.map((order) => (
                      <tr key={order.id} className="hover:bg-secondary/50 transition-colors">
                        <td className="px-5 py-4 text-muted-foreground whitespace-nowrap">
                          {formatLagosDateTime(order.created_at)}
                          <div className="text-[11px] text-muted-foreground/80 font-mono">{order.order_number}</div>
                        </td>
                        <td className="px-5 py-4">
                          <p className="font-semibold text-foreground">{order.buyer_name || "Guest"}</p>
                          {order.buyer_email && <p className="text-muted-foreground text-xs mt-0.5">{order.buyer_email}</p>}
                          {order.buyer_phone && <p className="text-muted-foreground text-xs mt-0.5">{order.buyer_phone}</p>}
                        </td>
                        <td className="px-5 py-4 font-medium text-foreground max-w-[220px]">
                          <Link
                            href={`/organizer/events/${order.event_id}/attendees`}
                            className="hover:text-primary hover:underline transition-colors"
                          >
                            {order.event_title}
                          </Link>
                        </td>
                        <td className="px-5 py-4 text-foreground">{order.tier || "-"}</td>
                        <td className="px-5 py-4 text-foreground font-semibold">{order.quantity}</td>
                        <td className="px-5 py-4 text-foreground font-bold whitespace-nowrap">
                          {formatNairaFromKobo(order.total_amount)}
                        </td>
                        <td className="px-5 py-4">
                          {order.promo_code ? (
                            <span className="bg-primary/10 text-primary border border-primary/20 px-2 py-0.5 rounded text-xs font-bold uppercase">
                              {order.promo_code}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          {order.checked_in ? (
                            <span className="flex w-fit items-center gap-1.5 bg-success/10 text-success px-2.5 py-1 rounded-full text-xs font-bold border border-success/20 whitespace-nowrap">
                              <CheckCircle2 className="w-3 h-3" />
                              Checked in
                            </span>
                          ) : order.checkin_status && order.checkin_status !== "Not checked in" ? (
                            <span className="flex w-fit items-center gap-1.5 bg-warning/10 text-warning px-2.5 py-1 rounded-full text-xs font-bold border border-warning/20 whitespace-nowrap">
                              <CheckCircle2 className="w-3 h-3" />
                              {order.checkin_status}
                            </span>
                          ) : (
                            <span className="flex w-fit items-center gap-1.5 bg-secondary text-muted-foreground px-2.5 py-1 rounded-full text-xs font-bold border border-border whitespace-nowrap">
                              <XCircle className="w-3 h-3" />
                              Not checked in
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="p-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  Showing {orders.length} of {ordersTotal} {ordersTotal === 1 ? "order" : "orders"}
                </p>
                {ordersHasMore && (
                  <button
                    type="button"
                    onClick={loadMoreOrders}
                    disabled={ordersLoadingMore}
                    className="px-5 py-2 rounded-lg bg-secondary hover:bg-secondary/80 border border-border text-sm font-bold text-foreground transition-colors disabled:opacity-60 inline-flex items-center gap-2"
                  >
                    {ordersLoadingMore && <Loader2 className="w-4 h-4 animate-spin" />}
                    See more
                  </button>
                )}
              </div>
            </div>
          )
        ) : (
          followers.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-muted-foreground">
              <Search className="w-12 h-12 text-muted-foreground/30 mb-4" />
              <p className="text-lg font-medium text-foreground">No followers found</p>
              <p>You don't have any followers matching your criteria.</p>
            </div>
          ) : (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-secondary text-muted-foreground text-sm uppercase tracking-wide">
                    <th className="px-6 py-4 font-semibold whitespace-nowrap">Name / Email</th>
                    <th className="px-6 py-4 font-semibold whitespace-nowrap">Followed Date</th>
                  </tr>
                </thead>
                <tbody className="text-sm divide-y divide-gray-100">
                  {followers.map((follower) => (
                    <tr key={follower.id} className="hover:bg-secondary/50 transition-colors">
                      <td className="px-6 py-4">
                        <p className="font-semibold text-foreground">{follower.name}</p>
                        <p className="text-muted-foreground text-xs mt-0.5">{follower.email}</p>
                      </td>
                      <td className="px-6 py-4 text-muted-foreground whitespace-nowrap">
                        {new Date(follower.followed_at).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
    </div>
  );
}
