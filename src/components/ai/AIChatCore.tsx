"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, ExternalLink } from "lucide-react";
import { aiApi, aiErrorMessage } from "@/lib/ai";
import AIActionCard, { SparkIcon } from "./AIActionCard";

export type AIContext = "PUBLIC" | "ORGANISER";

export function useAIChat(context: AIContext, token?: string | null) {
  const [chats, setChats] = useState<any[]>([]);
  const [chatId, setChatId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [eventId, setEventId] = useState<number | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const tempId = useRef(-1);

  const refreshChats = useCallback(async () => {
    const res = await aiApi(`/ai/chats/?context=${context}`, {}, token);
    if (res.ok) setChats(res.data?.results || []);
  }, [context, token]);

  useEffect(() => { refreshChats(); }, [refreshChats]);

  const newChat = useCallback(() => {
    setChatId(null);
    setTitle("");
    setMessages([]);
    setError("");
  }, []);

  const openChat = useCallback(async (id: number) => {
    setLoadingChat(true);
    setError("");
    const res = await aiApi(`/ai/chats/${id}/`, {}, token);
    setLoadingChat(false);
    if (!res.ok) {
      setError(aiErrorMessage(res.data, "Could not open that chat."));
      return;
    }
    const conv = res.data?.conversation;
    setChatId(conv?.id || id);
    setTitle(conv?.title || "");
    setEventId(conv?.event_id ?? null);
    setMessages(conv?.messages || []);
  }, [token]);

  const deleteChat = useCallback(async (id: number) => {
    const res = await aiApi(`/ai/chats/${id}/`, { method: "DELETE" }, token);
    if (!res.ok) {
      setError(aiErrorMessage(res.data, "Could not delete that chat."));
      return;
    }
    if (id === chatId) newChat();
    refreshChats();
  }, [chatId, newChat, refreshChats, token]);

  const updateAction = useCallback((updated: any) => {
    setMessages((prev) => prev.map((m) => ({
      ...m,
      cards: (m.cards || []).map((c: any) => (
        c.type === "action" && c.action?.id === updated.id
          ? { ...c, action: updated }
          : c
      )),
    })));
  }, []);

  const send = useCallback(async (text: string, opts: {
    eventId?: number | null;
    attachmentName?: string;
    attachmentUrl?: string;
    attachmentText?: string;
  } = {}): Promise<boolean> => {
    const content = text.trim();
    if (!content || sending) return false;
    setSending(true);
    setError("");

    let id = chatId;
    if (!id) {
      const created = await aiApi("/ai/chats/", {
        method: "POST",
        body: JSON.stringify({
          context,
          title: content.slice(0, 80),
          event_id: opts.eventId ?? eventId ?? null,
        }),
      }, token);
      if (!created.ok) {
        setSending(false);
        setError(aiErrorMessage(created.data, "Could not start a chat. Try again."));
        return false;
      }
      id = created.data?.id as number;
      setChatId(id);
      setChats((prev) => [{ id, context, title: content.slice(0, 80), updated_at: new Date().toISOString() }, ...prev.filter((c) => c.id !== id)]);
    }

    const optimistic = {
      id: tempId.current--,
      role: "USER",
      content,
      cards: [],
      attachment_name: opts.attachmentName || "",
    };
    setMessages((prev) => [...prev, optimistic]);
    const res = await aiApi(`/ai/chats/${id}/messages/`, {
      method: "POST",
      body: JSON.stringify({
        content,
        event_id: (opts.eventId ?? eventId) ?? undefined,
        attachment_name: opts.attachmentName || undefined,
        attachment_url: opts.attachmentUrl || undefined,
        attachment_text: opts.attachmentText || undefined,
      }),
    }, token);
    setSending(false);
    if (!res.ok) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setError(aiErrorMessage(res.data, "Circle AI could not answer. Try again."));
      return false;
    }
    const userMsg = res.data?.user_message;
    const assistantMsg = res.data?.message;
    setMessages((prev) => [
      ...prev.filter((m) => m.id !== optimistic.id),
      ...(userMsg ? [userMsg] : []),
      ...(assistantMsg ? [assistantMsg] : []),
    ]);
    const newTitle = res.data?.conversation?.title || title || content.slice(0, 80);
    setTitle(newTitle);
    setChats((prev) => prev.map((c) => c.id === id ? { ...c, title: newTitle, updated_at: new Date().toISOString() } : c));
    return true;
  }, [chatId, context, eventId, sending, title, token]);

  return {
    chats, chatId, title, eventId, setEventId, messages, loadingChat, sending, error,
    setError, refreshChats, newChat, openChat, deleteChat, send, updateAction,
  };
}

export function AIMessageList({
  messages, token, onActionUpdated, sending, compact = false, header,
}: {
  messages: any[];
  token?: string | null;
  onActionUpdated: (a: any) => void;
  sending?: boolean;
  compact?: boolean;
  header?: React.ReactNode;
}) {
  return (
    <>
      {header}
      {messages.map((m) => {
        if (m.role === "USER") {
          return (
            <div key={m.id} className="aiu">
              {m.content}
              {m.attachment_name && <div style={{ fontSize: 13, opacity: 0.85, marginTop: 6 }}>Attached: {m.attachment_name}</div>}
            </div>
          );
        }
        return (
          <div key={m.id} className={`aib2 ${compact ? "wf6" : ""}`}>
            <span className="aiv"><SparkIcon /></span>
            <div className="gr" style={{ minWidth: 0, flex: 1 }}>
              {m.content && (
                <p className={compact ? "" : "tx6"} style={{ whiteSpace: "pre-line" }}>{m.content}</p>
              )}
              {(m.cards || []).map((card: any, idx: number) => {
                if (card.type === "action" && card.action) {
                  return <AIActionCard key={`${m.id}-a-${card.action.id}-${idx}`} action={card.action} token={token} onUpdated={onActionUpdated} compact={compact} />;
                }
                if (card.type === "link" && card.url && String(card.url).startsWith("/")) {
                  return (
                    <div key={`${m.id}-l-${idx}`} className="dr6 mt16">
                      {card.label && <p className="b">{card.label}</p>}
                      {card.description && <p className="mu sm mt8">{card.description}</p>}
                      <Link href={card.url} className="bt w2 s mt12">
                        <ExternalLink className="h-[17px] w-[17px]" /> {card.label || "Open"}
                      </Link>
                    </div>
                  );
                }
                if (card.type === "groups" && Array.isArray(card.groups)) {
                  return (
                    <div key={`${m.id}-g-${idx}`} className="dr6 mt16">
                      <div className="v7-col" style={{ gap: 12 }}>
                        {card.groups.map((g: any) => (
                          <div key={g.key}>
                            <p className="b sm">{g.label}</p>
                            <div className="row wrap g8 mt8">
                              {(g.tools || []).map((t: any) => (
                                <span key={t.name} className="v7-tag">{t.title}</span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                }
                return null;
              })}
            </div>
          </div>
        );
      })}
      {sending && (
        <div className="aib2">
          <span className="aiv sp"><SparkIcon /></span>
          <div className="gr"><p className="mu">Thinking…</p></div>
        </div>
      )}
    </>
  );
}

export function AISuggestionButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="aiq" disabled={disabled} onClick={onClick}>
      {label}
    </button>
  );
}

export function AILinkButton({ label, href }: { label: string; href: string }) {
  return (
    <Link href={href} className="bt w2 s">
      {label} <ArrowRight className="h-[17px] w-[17px]" />
    </Link>
  );
}
