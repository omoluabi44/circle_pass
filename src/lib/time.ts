export const LAGOS_TZ = "Africa/Lagos";

function toDate(value?: string | number | Date | null): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

/** 12-hour time in Africa/Lagos, e.g. "9:42 PM". */
export function formatLagosTime(value?: string | number | Date | null): string {
  const d = toDate(value);
  if (!d) return "";
  return d
    .toLocaleTimeString("en-GB", {
      timeZone: LAGOS_TZ,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
    .replace(/\s+/g, " ")
    .toUpperCase();
}

/** Date in Africa/Lagos, e.g. "19 Dec 2026". */
export function formatLagosDate(value?: string | number | Date | null): string {
  const d = toDate(value);
  if (!d) return "";
  return d.toLocaleDateString("en-GB", {
    timeZone: LAGOS_TZ,
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** Date and 12-hour time in Africa/Lagos, e.g. "19 Dec 2026, 9:42 PM". */
export function formatLagosDateTime(value?: string | number | Date | null): string {
  const d = toDate(value);
  if (!d) return "";
  const date = formatLagosDate(d);
  const time = formatLagosTime(d);
  return date && time ? `${date}, ${time}` : date || time;
}

/** Format an amount already in naira as "₦25,000" (no decimals). */
export function formatNaira(amountNaira?: number | null): string {
  const n = Number(amountNaira || 0);
  const rounded = Math.round(isFinite(n) ? n : 0);
  return `₦${rounded.toLocaleString("en-NG")}`;
}

/** Format an amount stored in kobo as "₦25,000" (no decimals). */
export function formatNairaFromKobo(kobo?: number | null): string {
  return formatNaira(Number(kobo || 0) / 100);
}
