import { API_URL } from "./api/config";

export function koboToNaira(kobo?: number | null): string {
  const value = Number(kobo || 0) / 100;
  return `₦${value.toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;
}

export function formatVotingDate(value?: string | null): string {
  if (!value) return "";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleString("en-NG", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
  });
}

export function initials(name?: string): string {
  return (name || "CP").trim().split(/\s+/).slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join("") || "CP";
}

type ApiResult<T = any> = { ok: boolean; status: number; data: T };

export async function votingApi<T = any>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = {
    ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(`${API_URL}${path}`, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: { detail: "Can't reach CirclePass right now. Check your connection and try again." } as any };
  }
}

export async function uploadVotingImage(file: File): Promise<string> {
  const type = (file.type || "").toLowerCase();
  if (!["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"].includes(type)) {
    throw new Error("Use a JPG, PNG, WebP or GIF image.");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("That image is larger than 10MB. Choose a smaller one.");
  }
  const prep = await votingApi("/voting/upload-url/", {
    method: "POST",
    body: JSON.stringify({ filename: file.name, file_type: type }),
  });
  if (!prep.ok) throw new Error(prep.data?.detail || "Could not prepare the image upload.");
  const put = await fetch(prep.data.upload_url, {
    method: "PUT",
    headers: { "Content-Type": type },
    body: file,
  });
  if (!put.ok) throw new Error("The image upload failed. Try again.");
  return prep.data.file_url as string;
}

export async function uploadAuthImage(file: File, token: string): Promise<string> {
  const type = (file.type || "").toLowerCase();
  if (!["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"].includes(type)) {
    throw new Error("Use a JPG, PNG, WebP or GIF image.");
  }
  if (file.size > 10 * 1024 * 1024) throw new Error("That image is larger than 10MB. Choose a smaller one.");
  const prep = await votingApi(
    "/upload/presigned-url/",
    { method: "POST", body: JSON.stringify({ filename: file.name, file_type: type, folder: "gallery_media" }) },
    token,
  );
  if (!prep.ok) throw new Error(prep.data?.error || prep.data?.detail || "Could not prepare the image upload.");
  const put = await fetch(prep.data.upload_url, { method: "PUT", headers: { "Content-Type": type }, body: file });
  if (!put.ok) throw new Error("The image upload failed. Try again.");
  return prep.data.file_url as string;
}

export function errorMessage(data: any, fallback: string): string {
  if (!data) return fallback;
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data.errors) && data.errors.length) return String(data.errors[0]);
  if (typeof data.message === "string") return data.message;
  const first = Object.values(data).find((v) => typeof v === "string");
  return typeof first === "string" ? first : fallback;
}

export const MODE_LABELS: Record<string, string> = {
  VOTING: "Voting",
  NOMINATIONS_THEN_VOTING: "Nominations, then voting",
  NOMINATIONS_ONLY: "Nominations only",
  POLL: "Free poll",
};

export const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draft",
  PREPARATION: "Preparation",
  NOMINATIONS: "Nominations open",
  VOTING: "Voting open",
  ENDED: "Voting ended",
  PUBLISHED: "Results published",
  SUSPENDED: "Suspended",
  CANCELLED: "Cancelled",
  INVITED: "Waiting for nominee",
  AWAITING_PAYMENT: "Awaiting payment",
  PENDING_REVIEW: "Waiting for organiser",
  ACTIVE: "Active",
  REJECTED: "Declined",
  WITHDRAWN: "Withdrawn",
};

export function statusLabel(status?: string): string {
  return STATUS_LABELS[status || ""] || status || "";
}
