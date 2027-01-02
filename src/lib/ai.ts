import { API_URL } from "@/lib/api/config";

export type AIResult<T = any> = { ok: boolean; status: number; data: T };

export function getAiVisitorId(): string {
  if (typeof window === "undefined") return "";
  try {
    let key = localStorage.getItem("cp_ai_visitor");
    if (!key) {
      const rnd = typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      key = `v-${rnd}`.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 60);
      localStorage.setItem("cp_ai_visitor", key);
    }
    return key;
  } catch {
    return `v-${Date.now()}`;
  }
}

export async function aiApi<T = any>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<AIResult<T>> {
  const headers: Record<string, string> = {
    ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const method = (options.method || "GET").toUpperCase();
  const visitor = getAiVisitorId();
  let url = `${API_URL}${path}`;
  let body = options.body;
  if (!token && visitor) {
    if (method === "GET" || method === "DELETE") {
      url += `${url.includes("?") ? "&" : "?"}visitor_id=${encodeURIComponent(visitor)}`;
    } else if (typeof body === "string") {
      try {
        const parsed = JSON.parse(body);
        parsed.visitor_id = visitor;
        body = JSON.stringify(parsed);
      } catch {
        // leave body unchanged
      }
    }
  }
  try {
    const res = await fetch(url, { ...options, method, body, headers });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch {
    return {
      ok: false,
      status: 0,
      data: { detail: "Can't reach CirclePass right now. Check your connection and try again." } as any,
    };
  }
}

export async function uploadAiFlyer(file: File, token: string): Promise<string> {
  const type = (file.type || "").toLowerCase();
  const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"];
  if (!allowed.includes(type)) throw new Error("Use a JPG, PNG, WebP or GIF image.");
  if (file.size > 10 * 1024 * 1024) throw new Error("That image is larger than 10MB.");
  const prep = await aiApi(
    "/upload/presigned-url/",
    { method: "POST", body: JSON.stringify({ filename: file.name, file_type: type, folder: "event_covers" }) },
    token,
  );
  if (!prep.ok) throw new Error(prep.data?.error || prep.data?.detail || "Could not prepare the upload.");
  const put = await fetch(prep.data.upload_url, {
    method: "PUT",
    headers: { "Content-Type": type },
    body: file,
  });
  if (!put.ok) throw new Error("The image upload failed. Try again.");
  return prep.data.file_url as string;
}

export function errorText(data: any, fallback: string): string {
  if (!data) return fallback;
  if (typeof data.detail === "string") return data.detail;
  if (typeof data.error === "string") return data.error;
  if (typeof data.message === "string") return data.message;
  const first = Object.values(data).find((v) => typeof v === "string");
  return typeof first === "string" ? first : fallback;
}

export function nairaFromKobo(kobo: any): string {
  const value = Number(kobo || 0) / 100;
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: "NGN",
      maximumFractionDigits: value % 1 === 0 ? 0 : 2,
    }).format(value);
  } catch {
    return `₦${value.toLocaleString()}`;
  }
}

export function aiErrorMessage(data: any, fallback: string): string {
  return errorText(data, fallback);
}

export function shortAiDate(value?: string | null): string {
  if (!value) return "Date not set";
  try {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    return d.toLocaleString("en-NG", {
      weekday: "short", day: "numeric", month: "short",
      hour: "numeric", minute: "2-digit",
    });
  } catch {
    return String(value);
  }
}
