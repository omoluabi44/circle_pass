"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, Copy, ExternalLink, Plus, Share2, Trash2, Upload } from "lucide-react";
import { aiApi, aiErrorMessage, uploadAiFlyer } from "@/lib/ai";

type Props = {
  action: any;
  token?: string | null;
  onUpdated?: (action: any) => void;
  compact?: boolean;
};

const FIELD_LABELS: Record<string, string> = {
  title: "Name / subject",
  description: "Description",
  message: "Message",
  code: "Code",
  type: "Type",
  value: "Value",
  usage_limit: "Usage limit (0 = unlimited)",
  valid_until: "Valid until",
  name: "Name",
  role: "Role",
  email: "Email address",
  quantity: "Quantity",
  price_naira: "Price (₦)",
  price_kobo: "Price (₦)",
  vote_price_kobo: "Price per vote (₦)",
  new_name: "New name",
  is_active: "Ticket sales",
  enabled: "Enabled",
  absorb_fees: "Who pays the 5% fee",
  interest_list_enabled: "Pre-sale list",
  self_checkin_enabled: "Self check-in",
  dress_code: "Dress code",
  lineup: "Line-up",
  age_restriction: "Age rule",
  venue_name: "Venue",
  city: "City",
  state: "State",
  category: "Category",
  start_at: "Starts",
  end_at: "Ends",
  cover_image: "Flyer URL",
  custom_emails: "Email addresses",
  audience: "Audience",
  ticket_type_ids: "Ticket type IDs",
};

const LONG_FIELDS = new Set(["description", "message"]);
const BOOL_FIELDS = new Set(["is_active", "enabled", "absorb_fees", "interest_list_enabled", "self_checkin_enabled"]);
const KOBO_FIELDS = new Set(["price_kobo", "vote_price_kobo"]);

function asKobo(nairaValue: any): number {
  const n = Number(String(nairaValue ?? "").replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

function asNaira(kobo: any): string {
  const n = Number(kobo || 0);
  if (!Number.isFinite(n)) return "0";
  return String(n % 100 === 0 ? n / 100 : (n / 100).toFixed(2));
}

function isoForInput(value: any): string {
  const s = String(value || "");
  return s ? s.slice(0, 16) : "";
}

function isoFromInput(value: string): string {
  if (!value) return "";
  return value.length === 16 ? `${value}:00+01:00` : value;
}

function initialEditableValues(action: any): Record<string, any> {
  const source = action?.payload?.changes && typeof action.payload.changes === "object"
    ? action.payload.changes
    : action?.payload || {};
  const out: Record<string, any> = {};
  for (const key of action?.editable || []) {
    let v = source[key];
    if (KOBO_FIELDS.has(key)) v = asNaira(v);
    else if (key === "value" && action?.tool === "create_discount_code" && String(action?.payload?.type || "").toUpperCase() === "FIXED") v = asNaira(v);
    else if (key === "start_at" || key === "end_at") v = isoForInput(v);
    else if (Array.isArray(v)) v = v.join(", ");
    else if (typeof v === "boolean") v = v;
    out[key] = v ?? "";
  }
  return out;
}

export function SparkIcon({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20.6 14.6A9 9 0 1 1 13.6 3.15" />
      <path d="M12 6.9c.55 3.2 1.9 4.55 5.1 5.1-3.2.55-4.55 1.9-5.1 5.1-.55-3.2-1.9-4.55-5.1-5.1 3.2-.55 4.55-1.9 5.1-5.1z" fill="currentColor" strokeWidth="1" />
      <path d="M19.2 2.6c.3 1.75 1.05 2.5 2.8 2.8-1.75.3-2.5 1.05-2.8 2.8-.3-1.75-1.05-2.5-2.8-2.8 1.75-.3 2.5-1.05 2.8-2.8z" fill="currentColor" strokeWidth=".6" />
    </svg>
  );
}

export default function AIActionCard({ action, token, onUpdated, compact = false }: Props) {
  const [values, setValues] = useState<Record<string, any>>(() => initialEditableValues(action));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [tickets, setTickets] = useState<any[]>(() =>
    Array.isArray(action?.payload?.tickets)
      ? action.payload.tickets.map((t: any) => ({
          name: t.name || "",
          price_naira: asNaira(t.price_kobo ?? Math.round(Number(t.price || 0) * 100)),
          quantity: String(t.quantity ?? ""),
        }))
      : []
  );

  const isCreateEvent = action.tool === "create_event";
  const editable: string[] = action.editable || [];
  const isPending = action.status === "PENDING";
  const statusLabel = useMemo(() => ({
    PENDING: "Waiting for your approval",
    APPROVED: "Done",
    REJECTED: "Cancelled",
    FAILED: "Could not finish",
  } as Record<string, string>)[action.status as string] || action.status, [action.status]);

  const setField = (key: string, value: any) => setValues((prev) => ({ ...prev, [key]: value }));

  const setCover = (url: string) => setValues((prev) => ({ ...prev, cover_image: url }));

  const handleFlyer = async (file?: File | null) => {
    if (!file) return;
    setUploadError("");
    if (!token) {
      setUploadError("Sign in again to upload your flyer.");
      return;
    }
    setUploading(true);
    try {
      const url = await uploadAiFlyer(file, token);
      setCover(url);
    } catch (e: any) {
      setUploadError(e?.message || "Could not upload the flyer. Try again.");
    } finally {
      setUploading(false);
    }
  };

  const buildPayload = () => {
    const out: Record<string, any> = {};
    for (const key of editable) {
      const v = values[key];
      if (key === "start_at" || key === "end_at") out[key] = isoFromInput(String(v || ""));
      else if (KOBO_FIELDS.has(key)) out[key] = asKobo(v);
      else if (BOOL_FIELDS.has(key)) out[key] = Boolean(v);
      else if (key === "quantity" || key === "usage_limit") out[key] = Number(String(v || "0").replace(/[^0-9.-]/g, "")) || 0;
      else if (key === "value" && action.tool === "create_discount_code" && String(action.payload?.type || "").toUpperCase() === "FIXED") out[key] = asKobo(v);
      else if (Array.isArray(action.payload?.[key])) out[key] = String(v || "").split(",").map((s) => s.trim()).filter(Boolean);
      else if (key === "message" || key === "description") out[key] = String(v || "");
      else out[key] = v;
    }
    if (isCreateEvent) {
      out.tickets = tickets.map((t) => ({
        name: String(t.name || "").trim(),
        price_kobo: asKobo(t.price_naira),
        quantity: Number(String(t.quantity || "0").replace(/[^0-9]/g, "")) || 0,
      }));
    }
    return out;
  };

  const approve = async () => {
    setSaving(true);
    setError("");
    const res = await aiApi(`/ai/actions/${action.id}/approve/`, {
      method: "POST",
      body: JSON.stringify({ payload: buildPayload() }),
    }, token);
    setSaving(false);
    if (!res.ok) {
      setError(aiErrorMessage(res.data, "That did not finish. Check the details and try again."));
      if (res.data?.action) onUpdated?.(res.data.action);
      return;
    }
    onUpdated?.(res.data.action);
  };

  const reject = async () => {
    setSaving(true);
    setError("");
    const res = await aiApi(`/ai/actions/${action.id}/reject/`, { method: "POST", body: JSON.stringify({}) }, token);
    setSaving(false);
    if (!res.ok) {
      setError(aiErrorMessage(res.data, "Could not cancel that."));
      return;
    }
    onUpdated?.(res.data.action);
  };

  const result = action.result || {};
  const look = result.look || {};
  const publicUrl: string = result.public_url || "";
  const manageUrl: string = result.manage_url || (look.url && String(look.url).startsWith("/organizer") ? look.url : "");
  const otherUrl: string = look.url || "";

  const copyLink = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const shareLink = async () => {
    if (!publicUrl) return;
    try {
      if (navigator.share) await navigator.share({ title: result.title || action.title, url: publicUrl });
      else await copyLink();
    } catch {
      // user dismissed share sheet
    }
  };

  const renderField = (key: string) => {
    const label = FIELD_LABELS[key] || key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    const val = values[key];
    if (BOOL_FIELDS.has(key)) {
      const yes = Boolean(val);
      let options: string[] = ["No", "Yes"];
      if (key === "absorb_fees") options = ["Buyer pays fee", "Organiser pays fee"];
      if (key === "is_active") options = ["Off", "On sale"];
      return (
        <label className="f" key={key}>
          <span>{label}</span>
          <select className="in" value={yes ? "1" : "0"} onChange={(e) => setField(key, e.target.value === "1")}>
            <option value="0">{options[0]}</option>
            <option value="1">{options[1]}</option>
          </select>
        </label>
      );
    }
    if (LONG_FIELDS.has(key)) {
      return (
        <label className="f" key={key}>
          <span>{label}</span>
          <textarea className="in" rows={4} value={val ?? ""} onChange={(e) => setField(key, e.target.value)} />
        </label>
      );
    }
    if (key === "start_at" || key === "end_at") {
      return (
        <label className="f" key={key}>
          <span>{label}</span>
          <input className="in" type="datetime-local" value={val ?? ""} onChange={(e) => setField(key, e.target.value)} />
        </label>
      );
    }
    if (key === "valid_until") {
      return (
        <label className="f" key={key}>
          <span>{label}</span>
          <input className="in" type="date" value={String(val || "").slice(0, 10)} onChange={(e) => setField(key, `${e.target.value}T23:59:59+01:00`)} />
        </label>
      );
    }
    if (key === "role" && action.tool === "add_team_member") {
      return (
        <label className="f" key={key}>
          <span>{label}</span>
          <select className="in" value={String(val || "SCANNER")} onChange={(e) => setField(key, e.target.value)}>
            <option value="SCANNER">Scanner</option>
            <option value="CO_HOST">Co-host</option>
          </select>
        </label>
      );
    }
    if (key === "role" && action.tool === "create_tracking_code") {
      return (
        <label className="f" key={key}>
          <span>{label}</span>
          <select className="in" value={String(val || "PROMOTER")} onChange={(e) => setField(key, e.target.value)}>
            <option value="PROMOTER">Promoter</option>
            <option value="AFFILIATE">Affiliate</option>
            <option value="PARTNER">Partner</option>
          </select>
        </label>
      );
    }
    if (key === "audience") {
      return (
        <label className="f" key={key}>
          <span>{label}</span>
          <select className="in" value={String(val || "attendees_only")} onChange={(e) => setField(key, e.target.value)}>
            <option value="attendees_only">Ticket holders</option>
            <option value="custom_only">Only email addresses below</option>
            <option value="both">Ticket holders &amp; email addresses below</option>
          </select>
        </label>
      );
    }
    if (key === "mode" && action.tool === "create_contest") {
      return (
        <label className="f" key={key}>
          <span>{label}</span>
          <select className="in" value={String(val || "VOTING")} onChange={(e) => setField(key, e.target.value)}>
            <option value="VOTING">Voting (paid or free votes)</option>
            <option value="POLL">Free poll</option>
            <option value="NOMINATIONS_THEN_VOTING">Nominations, then voting</option>
            <option value="NOMINATIONS_ONLY">Nominations only</option>
          </select>
        </label>
      );
    }
    if (key === "type" && action.tool === "create_discount_code") {
      return (
        <label className="f" key={key}>
          <span>{label}</span>
          <select className="in" value={String(val || "PERCENTAGE")} onChange={(e) => setField(key, e.target.value)}>
            <option value="PERCENTAGE">Percentage off</option>
            <option value="FIXED">Fixed naira off</option>
          </select>
        </label>
      );
    }
    if (key === "tickets") return null;
    if (key === "cover_image") {
      return (
        <div key={key} style={{ gridColumn: "1 / -1" }}>
          <label className="fy18" style={{ cursor: uploading ? "progress" : "pointer" }}>
            <input type="file" accept="image/*" className="sr" disabled={uploading} onChange={(e) => handleFlyer(e.target.files?.[0])} />
            <span className="av"><Upload className="i" /></span>
            <span>
              <b className="b">{uploading ? "Uploading flyer?" : values.cover_image ? "Change flyer" : "Add a flyer"}</b>
              <span className="mu sm">JPG, PNG, WebP or GIF up to 10MB.</span>
            </span>
          </label>
          {values.cover_image && (
            <div className="mt8" style={{ display: "flex", alignItems: "center", gap: 12 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={String(values.cover_image)} alt="Flyer preview" style={{ width: 72, height: 90, objectFit: "cover", borderRadius: 12 }} />
              <button type="button" className="lk sm" onClick={() => setCover("")}>Remove flyer</button>
            </div>
          )}
          {uploadError && <div className="v7-err mt8" role="alert">{uploadError}</div>}
        </div>
      );
    }
    const isNumber = key === "quantity" || key === "usage_limit" || KOBO_FIELDS.has(key) || key === "value";
    const prefix = KOBO_FIELDS.has(key) || (key === "value" && String(action.payload?.type || "").toUpperCase() === "FIXED") ? "₦" : "";
    return (
      <label className="f" key={key}>
        <span>{label}</span>
        <div className={prefix ? "row g8" : undefined}>
          {prefix && <span aria-hidden="true" style={{ fontWeight: 700 }}>{prefix}</span>}
          <input
            className="in"
            type={isNumber ? "number" : "text"}
            inputMode={isNumber ? "decimal" : undefined}
            min={isNumber ? 0 : undefined}
            value={val ?? ""}
            onChange={(e) => setField(key, e.target.value)}
          />
        </div>
      </label>
    );
  };

  if (!isPending) {
    return (
      <div className="dr6 mt16" style={compact ? { padding: "14px 16px" } : undefined}>
        <div className="row sb g8">
          <h3 style={{ fontSize: 17 }}>{action.title}</h3>
          <span className={`v7-tag ${action.status === "APPROVED" ? "ok" : ""}`}>{statusLabel}</span>
        </div>
        {action.status === "REJECTED" ? (
          <p className="mu sm mt8">Nothing was changed.</p>
        ) : action.status === "APPROVED" ? (
          <>
            {look.heading && <p className="b mt12">{look.heading}</p>}
            {(look.lines || []).length > 0 && (
              <div className="mt8">
                {(look.lines || []).map((line: string, i: number) => (
                  <p key={i} className="mu sm">{line}</p>
                ))}
              </div>
            )}
            {!look.heading && action.summary && <p className="mu sm mt8">{action.summary}</p>}
            {(publicUrl || manageUrl || (otherUrl && otherUrl !== publicUrl)) && (
              <div className="row wrap g8 mt16">
                {publicUrl && (
                  <>
                    <button type="button" className="bt s" onClick={shareLink}>
                      <Share2 className="h-[17px] w-[17px]" /> Share
                    </button>
                    <button type="button" className="bt w2 s" onClick={copyLink}>
                      {copied ? <Check className="h-[17px] w-[17px]" /> : <Copy className="h-[17px] w-[17px]" />}
                      {copied ? "Copied" : "Copy link"}
                    </button>
                  </>
                )}
                {manageUrl && (
                  <Link href={manageUrl} className={publicUrl ? "bt w2 s" : "bt s"}>
                    <ExternalLink className="h-[17px] w-[17px]" /> {result.manage_label || "Manage event"}
                  </Link>
                )}
                {!publicUrl && !manageUrl && otherUrl && (
                  <Link href={otherUrl} className="bt w2 s">
                    <ExternalLink className="h-[17px] w-[17px]" /> Open
                  </Link>
                )}
              </div>
            )}
          </>
        ) : (
          <p className="mu sm mt8">{action.error || "That did not finish. Open the normal screen to check."}</p>
        )}
        {action.error && action.status !== "APPROVED" && <div className="v7-err mt8">{action.error}</div>}
      </div>
    );
  }

  if (isCreateEvent) {
    return (
      <div className="dr6 mt16">
        <h3>New event</h3>
        {!compact && <p className="mu sm mt8">{action.summary}</p>}
        <div className="af7 af18 mt12">
          {editable.includes("title") && (
            <div className="wf">
              <label className="f"><span>Event name</span>
                <input className="in" value={values.title ?? ""} onChange={(e) => setField("title", e.target.value)} />
              </label>
            </div>
          )}
          {editable.includes("start_at") && (
            <div className="wf">
              <label className="f"><span>Date</span>
                <input className="in" type="date" value={String(values.start_at || "").slice(0, 10)} onChange={(e) => setField("start_at", `${e.target.value}T${String(values.start_at || "20:00").slice(11, 16) || "20:00"}`)} />
              </label>
            </div>
          )}
          {editable.includes("start_at") && (
            <div>
              <label className="f"><span>Starts</span>
                <input className="in" type="time" value={String(values.start_at || "").slice(11, 16)} onChange={(e) => setField("start_at", `${String(values.start_at || "").slice(0, 10)}T${e.target.value}`)} />
              </label>
            </div>
          )}
          {editable.includes("end_at") && (
            <div>
              <label className="f"><span>Ends</span>
                <input className="in" type="time" value={String(values.end_at || "").slice(11, 16)} onChange={(e) => setField("end_at", `${String(values.end_at || values.start_at || "").slice(0, 10)}T${e.target.value}`)} />
              </label>
            </div>
          )}
          {editable.includes("end_at") && (
            <div>
              <label className="f"><span>End date</span>
                <input className="in" type="date" value={String(values.end_at || "").slice(0, 10)} onChange={(e) => setField("end_at", `${e.target.value}T${String(values.end_at || "23:59").slice(11, 16)}`)} />
              </label>
            </div>
          )}
          {editable.includes("venue_name") && (
            <div><label className="f"><span>Venue</span><input className="in" value={values.venue_name ?? ""} onChange={(e) => setField("venue_name", e.target.value)} /></label></div>
          )}
          {editable.includes("city") && (
            <div><label className="f"><span>City</span><input className="in" value={values.city ?? ""} onChange={(e) => setField("city", e.target.value)} /></label></div>
          )}
          {editable.includes("state") && (
            <div><label className="f"><span>State</span><input className="in" value={values.state ?? ""} onChange={(e) => setField("state", e.target.value)} /></label></div>
          )}
          {editable.includes("category") && (
            <div><label className="f"><span>Category</span><input className="in" value={values.category ?? ""} onChange={(e) => setField("category", e.target.value)} /></label></div>
          )}
        </div>

        {editable.includes("tickets") && (
          <div className="mt16">
            <p className="b sm">Tickets: name, price, how many</p>
            <div className="v7-col" style={{ gap: 8, marginTop: 8 }}>
              {tickets.map((t, idx) => (
                <div key={idx} className="row wrap g8" style={{ alignItems: "flex-end" }}>
                  <label className="f" style={{ flex: "2 1 140px" }}>
                    <span>Ticket {idx + 1} name</span>
                    <input className="in" value={t.name} onChange={(e) => setTickets((prev) => prev.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))} placeholder="Regular" />
                  </label>
                  <label className="f" style={{ flex: "1 1 90px" }}>
                    <span>Price (₦)</span>
                    <input className="in" type="number" min={0} value={t.price_naira} onChange={(e) => setTickets((prev) => prev.map((x, i) => i === idx ? { ...x, price_naira: e.target.value } : x))} placeholder="0" />
                  </label>
                  <label className="f" style={{ flex: "1 1 90px" }}>
                    <span>How many</span>
                    <input className="in" type="number" min={1} value={t.quantity} onChange={(e) => setTickets((prev) => prev.map((x, i) => i === idx ? { ...x, quantity: e.target.value } : x))} placeholder="100" />
                  </label>
                  <button type="button" className="ib o" aria-label={`Remove ticket ${idx + 1}`} onClick={() => setTickets((prev) => prev.filter((_, i) => i !== idx))}>
                    <Trash2 className="i" />
                  </button>
                </div>
              ))}
              <button type="button" className="bt w2 s" style={{ alignSelf: "flex-start" }} onClick={() => setTickets((prev) => [...prev, { name: "", price_naira: "0", quantity: "100" }])}>
                <Plus className="h-[17px] w-[17px]" /> Add ticket type
              </button>
            </div>
          </div>
        )}

        {editable.includes("description") && (
          <div className="mt12">
            <label className="f">
              <span>About the event</span>
              <textarea className="in" rows={4} value={values.description ?? ""} onChange={(e) => setField("description", e.target.value)} />
            </label>
          </div>
        )}

        {editable.includes("dress_code") && (
          <div className="mt12">{renderField("dress_code")}</div>
        )}
        {editable.includes("lineup") && (
          <div className="mt12">{renderField("lineup")}</div>
        )}
        {editable.includes("absorb_fees") && (
          <div className="mt12">{renderField("absorb_fees")}</div>
        )}

        {editable.includes("cover_image") && (
          <div className="mt16">
            <label className="fy18" style={{ cursor: uploading ? "progress" : "pointer" }}>
              <input type="file" accept="image/*" className="sr" disabled={uploading} onChange={(e) => handleFlyer(e.target.files?.[0])} />
              <span className="av"><Upload className="i" /></span>
              <span>
                <b className="b">{uploading ? "Uploading flyer…" : values.cover_image ? "Change your flyer" : "Add your flyer"}</b>
                <span className="mu sm">{values.cover_image ? "JPG, PNG, WebP or GIF. It will show on the event page." : "Any size or shape. Choose a JPG, PNG, WebP or GIF image."}</span>
              </span>
            </label>
            {values.cover_image && (
              <div className="mt12" style={{ display: "flex", alignItems: "center", gap: 12 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={String(values.cover_image)} alt="Event flyer preview" style={{ width: 84, height: 105, objectFit: "cover", borderRadius: 14 }} />
                <button type="button" className="lk sm" onClick={() => setCover("")}>Remove flyer</button>
              </div>
            )}
            {uploadError && <div className="v7-err mt8" role="alert">{uploadError}</div>}
          </div>
        )}

        {error && <div className="v7-err mt12" role="alert">{error}</div>}
        <div className="row wrap g8 mt16">
          <button type="button" className="bt s" disabled={saving || uploading} onClick={approve}>
            {saving ? "Publishing…" : "Publish event"}
          </button>
          <button type="button" className="bt w2 s" disabled={saving} onClick={reject}>Cancel</button>
        </div>
        <p className="mu sm mt8">This creates a real event on CirclePass. The event link, Share and Manage buttons appear after you publish.</p>
      </div>
    );
  }

  return (
    <div className="dr6 mt16" style={compact ? { padding: "14px 16px" } : undefined}>
      <h3 style={{ fontSize: 18 }}>{action.title}</h3>
      {action.summary && <p className="mu sm mt8">{action.summary}</p>}
      {editable.length > 0 && (
        <div className="af7 af18 mt12">
          {editable.map((key) => renderField(key))}
        </div>
      )}
      {error && <div className="v7-err mt12" role="alert">{error}</div>}
      <div className="row wrap g8 mt16">
        <button type="button" className="bt s" disabled={saving} onClick={approve}>
          {saving ? "Saving…" : "Approve"}
        </button>
        <button type="button" className="bt w2 s" disabled={saving} onClick={reject}>Cancel</button>
      </div>
      <p className="mu sm mt8">Nothing happens on CirclePass until you approve this card.</p>
    </div>
  );
}
