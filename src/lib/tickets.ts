export function formatTierLabel(ticket: { tier?: string; name?: string } | null | undefined): string {
  if (!ticket) return "TICKET";
  const tier = (ticket.tier || "").trim();
  const name = (ticket.name || "").trim();
  // Prefer the human-friendly tier label when it is a real tier (not CUSTOM).
  const raw = tier && tier.toUpperCase() !== "CUSTOM" ? tier : name || tier || "TICKET";
  return raw.replace(/_/g, " ").replace(/\s+/g, " ").trim().toUpperCase();
}

/** Clean label for a ticket type where tier and name may repeat (e.g. "FREE - FREE"). */
export function formatTicketTypeLabel(tier?: string | null, name?: string | null): string {
  const t = (tier || "").replace(/_/g, " ").trim().toUpperCase();
  const n = (name || "").replace(/_/g, " ").trim().toUpperCase();
  if (!t) return n || "TICKET";
  if (!n || t === n || n === "ADMISSION" || n === "TICKET") return t;
  if (n.includes(t)) return n;
  return t;
}

export function isTierSoldOutNow(ticket: any, now: Date = new Date()): boolean {
  if (!ticket) return false;
  const saleEnd = ticket.sale_end ? new Date(ticket.sale_end) : null;
  const isSaleEnded = Boolean(saleEnd && now > saleEnd);
  return Boolean(
    ticket.is_sold_out ||
      isSaleEnded ||
      (ticket.quantity > 0 && (ticket.quantity_sold ?? 0) >= ticket.quantity)
  );
}

export function sortTiersOnSaleFirst(tickets: any[] | undefined, now: Date = new Date()): any[] {
  return [...(tickets || [])].sort((a, b) => {
    const aSold = isTierSoldOutNow(a, now) ? 1 : 0;
    const bSold = isTierSoldOutNow(b, now) ? 1 : 0;
    return aSold - bSold;
  });
}
