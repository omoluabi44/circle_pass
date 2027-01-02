"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarDays, LayoutGrid, Megaphone, Plus, Send, Sparkles as SparklesIcon, Trash2, Upload, X,
} from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { aiApi, aiErrorMessage, uploadAiFlyer } from "@/lib/ai";
import { AIMessageList, useAIChat } from "@/components/ai/AIChatCore";
import AIMicButton from "@/components/ai/AIMicButton";
import { SparkIcon } from "@/components/ai/AIActionCard";

const SUGGESTION_ICONS = [LayoutGrid, Megaphone, CalendarDays, SparklesIcon];

type Attachment = {
  name: string;
  url?: string;
  text?: string;
};

export default function AIOrganizerClient() {
  const router = useRouter();
  const { data: session, status } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [config, setConfig] = useState<any>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState("");
  const [events, setEvents] = useState<any[]>([]);
  const [input, setInput] = useState("");
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [uploading, setUploading] = useState(false);
  const [attachError, setAttachError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const chat = useAIChat("ORGANISER", token);

  const load = useCallback(async () => {
    if (!token) return;
    setConfigLoading(true);
    setConfigError("");
    const [cfgRes, evRes] = await Promise.all([
      aiApi("/ai/config/", {}, token),
      aiApi("/events/", {}, token),
    ]);
    setConfigLoading(false);
    if (!cfgRes.ok) {
      setConfig(null);
      setConfigError(aiErrorMessage(cfgRes.data, "Circle AI is not available right now."));
    } else {
      setConfig(cfgRes.data);
    }
    if (evRes.ok) {
      const rows = Array.isArray(evRes.data) ? evRes.data : (evRes.data?.results || []);
      setEvents(Array.isArray(rows) ? rows : []);
    }
  }, [token]);

  useEffect(() => {
    if (status === "loading") return;
    if (status === "unauthenticated") {
      router.replace("/login?callbackUrl=/organizer/ai");
      return;
    }
    load();
  }, [status, token, router, load]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [chat.messages, chat.sending]);

  useEffect(() => {
    if (chat.messages.length > 0) {
      const t = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [chat.chatId, chat.messages.length]);

  const ready = Boolean(config?.ready && config?.can_organiser);
  const hasMessages = chat.messages.length > 0;
  const suggestions: string[] = config?.suggestions?.ORGANISER || [];

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if ((!text && !attachment) || chat.sending || uploading) return;
    const content = text || "I attached a file.";
    setInput("");
    setAttachError("");
    const ok = await chat.send(content, {
      eventId: chat.eventId,
      attachmentName: attachment?.name,
      attachmentUrl: attachment?.url,
      attachmentText: attachment?.text,
    });
    if (!ok) {
      setInput(text);
      return;
    }
    setAttachment(null);
  };

  const ask = async (text: string) => {
    if (chat.sending) return;
    await chat.send(text, { eventId: chat.eventId });
  };

  const handleFile = async (file?: File | null) => {
    if (!file) return;
    setAttachError("");
    const name = file.name || "attachment";
    const lower = name.toLowerCase();
    if (file.type.startsWith("image/")) {
      if (!token) {
        setAttachError("Sign in again to upload a flyer.");
        return;
      }
      setUploading(true);
      try {
        const url = await uploadAiFlyer(file, token);
        setAttachment({ name, url });
      } catch (err: any) {
        setAttachError(err?.message || "Could not upload that image. Try again.");
      } finally {
        setUploading(false);
      }
      return;
    }
    const textLike = file.type.startsWith("text/") || lower.endsWith(".csv") || lower.endsWith(".txt") || lower.endsWith(".md");
    if (textLike) {
      try {
        const raw = await file.text();
        setAttachment({ name, text: raw.slice(0, 12000) });
      } catch {
        setAttachError("Could not read that file. Try a CSV, TXT or MD file.");
      }
      return;
    }
    setAttachError("Use a JPG, PNG, WebP, GIF, CSV, TXT or MD file.");
  };

  const selectEvent = async (value: string) => {
    const id = value ? Number(value) : null;
    chat.setEventId(id);
    if (chat.chatId) {
      const res = await aiApi(`/ai/chats/${chat.chatId}/`, {
        method: "PATCH",
        body: JSON.stringify({ event_id: id }),
      }, token);
      if (!res.ok) chat.setError(aiErrorMessage(res.data, "Could not change the event for this chat."));
      else chat.setError("");
    }
  };

  if (status === "loading" || configLoading) {
    return (
      <div className="a6 org nh">
        <section className="a6m">
          <div className="a6w">
            <div className="v7-empty">Loading Circle AI…</div>
          </div>
        </section>
      </div>
    );
  }

  if (!ready) {
    const canOrg = Boolean(config?.can_organiser);
    const message = !config
      ? (configError || "Circle AI is not available right now.")
      : !canOrg && config?.ready
        ? "Circle AI for organisers is only available to organiser and co-host accounts."
        : config?.reason === "switch_off"
          ? "Circle AI has not been switched on yet. Check back soon."
          : "Circle AI is not set up yet. Check back soon.";
    return (
      <div className="a6 org nh">
        <section className="a6m">
          <div className="a6w">
            <div className="ob6" aria-hidden="true">
              <i className="r1"><b /></i>
              <i className="r2"><b /></i>
              <i className="r3"><b /></i>
              <span><SparkIcon /></span>
            </div>
            <h1>Circle AI</h1>
            <p className="lead mt8">{message}</p>
            <div className="row wrap g8 mt24" style={{ justifyContent: "center" }}>
              <Link href="/organizer" className="bt">Back to dashboard</Link>
              <Link href="/organizer/events" className="bt w2">Your events</Link>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const inputForm = (placeholder: string) => (
    <form className="a6c" onSubmit={submit}>
      <input
        ref={inputRef}
        type="text"
        placeholder={placeholder}
        aria-label="Your message"
        autoComplete="off"
        maxLength={4000}
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />
      {attachment && (
        <div className="row wrap g8 mt8" style={{ alignItems: "center" }}>
          <span className="v7-tag">
            {attachment.name}{attachment.text ? " (read as text)" : ""}
          </span>
          <button type="button" className="ib o" aria-label="Remove attachment" onClick={() => setAttachment(null)}>
            <X className="i" style={{ width: 16, height: 16 }} />
          </button>
        </div>
      )}
      <div className="row wrap g8" style={{ alignItems: "center" }}>
        <label className="ib o" title="Add a flyer, plan or list">
          <input
            type="file"
            className="sr"
            accept="image/*,.csv,.txt,.md"
            aria-label="Add a flyer, plan or list"
            disabled={uploading || chat.sending}
            onChange={(e) => { handleFile(e.target.files?.[0]); e.currentTarget.value = ""; }}
          />
          {uploading ? <span className="mu sm">Uploading…</span> : <Upload className="i" />}
        </label>
        <label className="sp6">
          <CalendarDays className="i" style={{ width: 17, height: 17 }} />
          <select
            aria-label="Which event"
            value={chat.eventId ? String(chat.eventId) : ""}
            onChange={(e) => selectEvent(e.target.value)}
          >
            <option value="">All events</option>
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>{ev.title}</option>
            ))}
          </select>
        </label>
        <span className="gr" style={{ flex: 1 }} />
        <AIMicButton onText={(t) => setInput((prev) => (prev ? `${prev} ${t}` : t))} />
        <button
          type="submit"
          className="bt s sn6"
          aria-label="Send"
          disabled={chat.sending || uploading || (!input.trim() && !attachment)}
        >
          <Send className="i" />
        </button>
      </div>
      {attachError && <div className="v7-err mt8" role="alert">{attachError}</div>}
    </form>
  );

  return (
    <div className={`a6 org nh ${hasMessages ? "has" : ""}`}>
      <aside className="a6s">
        <div className="row sb">
          <b className="b">Chats</b>
          <button type="button" className="ib o" aria-label="New chat" title="New chat" onClick={chat.newChat}>
            <Plus className="i" />
          </button>
        </div>
        <div className="hs6 mt12">
          {chat.chats.length === 0 ? (
            <p className="mu sm">Your chats stay here, so you can come back to them.</p>
          ) : (
            chat.chats.map((c) => (
              <div key={c.id} className="row g8" style={{ alignItems: "center" }}>
                <button
                  type="button"
                  className={c.id === chat.chatId ? "on gr" : "gr"}
                  style={{ textAlign: "left", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}
                  onClick={() => chat.openChat(c.id)}
                >
                  {c.title || "New chat"}
                </button>
                <button
                  type="button"
                  className="ib o"
                  aria-label={`Delete chat ${c.title || "New chat"}`}
                  onClick={() => chat.deleteChat(c.id)}
                >
                  <Trash2 className="i" style={{ width: 16, height: 16 }} />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      <section className="a6m">
        <div className="a6t">
          <span />
          <button type="button" className="bt w2 s" onClick={chat.newChat}>
            <Plus className="i" /> New chat
          </button>
        </div>

        {!hasMessages ? (
          <div className="a6w">
            <div className="ob6" aria-hidden="true">
              <i className="r1"><b /></i>
              <i className="r2"><b /></i>
              <i className="r3"><b /></i>
              <span><SparkIcon /></span>
            </div>
            <h1>What do you need today?</h1>
            <p className="lead mt8">
              Circle AI is your assistant. Ask about your sales, or tell it to add a ticket, create a code or write an email.
            </p>

            <div className="a6f mt24">
              {inputForm("Ask, plan, write or create")}
              <p className="mu sm c mt8">Circle can make mistakes. It never sends or pays without you.</p>
            </div>

            {suggestions.length > 0 && (
              <div className="tl6">
                {suggestions.slice(0, 4).map((s, idx) => {
                  const Icon = SUGGESTION_ICONS[idx % SUGGESTION_ICONS.length];
                  return (
                    <button key={s} type="button" disabled={chat.sending} onClick={() => ask(s)}>
                      <span className="av"><Icon className="i" /></span>
                      <b>{s}</b>
                    </button>
                  );
                })}
              </div>
            )}

            {events.length > 0 && (
              <div className="kn6">
                <p className="b sm">Your events</p>
                {events.slice(0, 3).map((ev) => (
                  <button key={ev.id} type="button" disabled={chat.sending} onClick={() => ask(`How are sales for ${ev.title}?`)}>
                    <span className="gr">
                      <b>{ev.title}</b>
                      <span className="mu sm">Ask about sales, tickets or changes</span>
                    </span>
                    <Send className="i" style={{ width: 18, height: 18 }} />
                  </button>
                ))}
              </div>
            )}

            {chat.error && <div className="v7-err mt16" role="alert">{chat.error}</div>}
          </div>
        ) : (
          <>
            <div className="ail" id="ail" aria-live="polite" ref={scrollRef}>
              <AIMessageList
                messages={chat.messages}
                token={token}
                onActionUpdated={chat.updateAction}
                sending={chat.sending}
              />
              {chat.error && <div className="v7-err" role="alert">{chat.error}</div>}
              {suggestions.length > 0 && (
                <div className="fu6">
                  {suggestions.slice(0, 3).map((s) => (
                    <button key={s} type="button" className="aiq" disabled={chat.sending} onClick={() => ask(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="a6f">
              {inputForm("Ask a follow-up")}
              <p className="mu sm c mt8">Circle can make mistakes. It never sends or pays without you.</p>
            </div>
          </>
        )}
      </section>

      {hasMessages && (
        <aside className="a6r">
          <b className="b">Your events</b>
          <div className="hs6 mt12">
            {events.length === 0 ? (
              <p className="mu sm">No events yet.</p>
            ) : (
              events.slice(0, 8).map((ev) => (
                <Link key={ev.id} href={`/organizer/events/${ev.id}`} className="mu sm" style={{ display: "block", padding: "8px 2px" }}>
                  {ev.title}
                </Link>
              ))
            )}
          </div>
          <div className="mt16" style={{ borderTop: "1px solid var(--ln)", paddingTop: 12 }}>
            <Link className="lk sm" href="/organizer/events">All events</Link>
            <Link className="lk sm" href="/organizer/events/create" style={{ display: "block", marginTop: 8 }}>Create event</Link>
            <Link className="lk sm" href="/organizer/wallet" style={{ display: "block", marginTop: 8 }}>Wallet</Link>
          </div>
        </aside>
      )}
    </div>
  );
}
