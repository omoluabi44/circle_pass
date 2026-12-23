export type TicketDesignKey =
  | "GENERAL_ADMISSION"
  | "VIP"
  | "VVIP"
  | "SPECIAL_GUEST"
  | "COMPLIMENTARY";

export type TicketDesign = {
  key: TicketDesignKey;
  label: string;
  headerHex: string;
  accentHex: string;
  badgeClass: string;
  headerClass: string;
  accentTextClass: string;
  borderClass: string;
  ribbon: string;
};

const DESIGNS: Record<TicketDesignKey, TicketDesign> = {
  GENERAL_ADMISSION: {
    key: "GENERAL_ADMISSION",
    label: "General Admission",
    headerHex: "#5046E5",
    accentHex: "#6366f1",
    badgeClass: "bg-white/95 text-primary",
    headerClass: "bg-primary",
    accentTextClass: "text-primary",
    borderClass: "border-border",
    ribbon: "GENERAL ADMISSION",
  },
  VIP: {
    key: "VIP",
    label: "VIP",
    headerHex: "#141414",
    accentHex: "#d4a017",
    badgeClass: "bg-amber-300 text-black",
    headerClass: "bg-neutral-950",
    accentTextClass: "text-amber-500",
    borderClass: "border-amber-400/70",
    ribbon: "VIP ACCESS",
  },
  VVIP: {
    key: "VVIP",
    label: "VVIP",
    headerHex: "#0a0a0a",
    accentHex: "#f5d77a",
    badgeClass: "bg-[#f5d77a] text-black",
    headerClass: "bg-black",
    accentTextClass: "text-[#b8860b]",
    borderClass: "border-[#f5d77a]",
    ribbon: "VVIP EXPERIENCE",
  },
  SPECIAL_GUEST: {
    key: "SPECIAL_GUEST",
    label: "Special Guest",
    headerHex: "#065f46",
    accentHex: "#10b981",
    badgeClass: "bg-emerald-100 text-emerald-800",
    headerClass: "bg-emerald-800",
    accentTextClass: "text-emerald-700",
    borderClass: "border-emerald-400/70",
    ribbon: "SPECIAL GUEST",
  },
  COMPLIMENTARY: {
    key: "COMPLIMENTARY",
    label: "Complimentary",
    headerHex: "#6d28d9",
    accentHex: "#8b5cf6",
    badgeClass: "bg-violet-100 text-violet-800",
    headerClass: "bg-violet-700",
    accentTextClass: "text-violet-700",
    borderClass: "border-violet-400/70",
    ribbon: "COMPLIMENTARY PASS",
  },
};

export function getTicketDesign(category?: string | null): TicketDesign {
  const key = String(category || "GENERAL_ADMISSION").toUpperCase() as TicketDesignKey;
  return DESIGNS[key] || DESIGNS.GENERAL_ADMISSION;
}
