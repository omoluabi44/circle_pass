import { API_URL } from "./api/config";

export type ApiResult<T = any> = { ok: boolean; status: number; data: T };

export async function conferenceApi<T = any>(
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

export async function uploadConferenceAsset(file: File): Promise<string> {
  const type = (file.type || "").toLowerCase();
  const allowed = [
    "image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif",
    "application/pdf",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ];
  if (!allowed.includes(type)) throw new Error("Use a JPG, PNG, WebP, PDF or PowerPoint file.");
  if (file.size > 25 * 1024 * 1024) throw new Error("That file is larger than 25MB. Choose a smaller one.");
  const prep = await conferenceApi("/conferences/upload-url/", {
    method: "POST",
    body: JSON.stringify({ filename: file.name, file_type: type }),
  });
  if (!prep.ok) throw new Error(prep.data?.detail || "Could not prepare the upload.");
  const put = await fetch(prep.data.upload_url, {
    method: "PUT",
    headers: { "Content-Type": type },
    body: file,
  });
  if (!put.ok) throw new Error("The upload failed. Try again.");
  return prep.data.file_url as string;
}

export async function uploadEventAsset(file: File, token: string): Promise<string> {
  const type = (file.type || "").toLowerCase();
  if (!["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"].includes(type)) {
    throw new Error("Use a JPG, PNG, WebP or GIF image.");
  }
  if (file.size > 10 * 1024 * 1024) throw new Error("That image is larger than 10MB.");
  const prep = await conferenceApi(
    "/upload/presigned-url/",
    { method: "POST", body: JSON.stringify({ filename: file.name, file_type: type, folder: "gallery_media" }) },
    token,
  );
  if (!prep.ok) throw new Error(prep.data?.error || prep.data?.detail || "Could not prepare the upload.");
  const put = await fetch(prep.data.upload_url, { method: "PUT", headers: { "Content-Type": type }, body: file });
  if (!put.ok) throw new Error("The image upload failed. Try again.");
  return prep.data.file_url as string;
}

export function getAttendeeKey(): string {
  if (typeof window === "undefined") return "";
  try {
    let key = localStorage.getItem("cp_conference_attendee_key");
    if (!key) {
      const rnd = typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `a-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      key = rnd;
      localStorage.setItem("cp_conference_attendee_key", key);
    }
    return key;
  } catch {
    return `a-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function formatConferenceDate(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" });
}

export function formatConferenceTime(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });
}

export function formatConferenceDateTime(value?: string | null): string {
  if (!value) return "";
  return `${formatConferenceDate(value)} ? ${formatConferenceTime(value)}`;
}

export function toLocalInput(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function toIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function initials(name?: string): string {
  return (name || "CP").trim().split(/\s+/).slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join("") || "CP";
}

export function errorMessage(data: any, fallback: string): string {
  if (!data) return fallback;
  if (typeof data.detail === "string") return data.detail;
  if (typeof data.error === "string") return data.error;
  if (typeof data.message === "string") return data.message;
  const first = Object.values(data).find((v) => typeof v === "string");
  return typeof first === "string" ? first : fallback;
}
