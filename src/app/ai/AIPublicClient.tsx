"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarDays, Plus, Send, Ticket, Trash2, Users, Vote,
} from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { aiApi } from "@/lib/ai";
import { AIMessageList, useAIChat } from "@/components/ai/AIChatCore";
import AIMicButton from "@/components/ai/AIMicButton";
import { SparkIcon } from "@/components/ai/AIActionCard";

const SUGGESTION_ICONS = [CalendarDays, Ticket, Vote, Users];

export default function AIPublicClient() {
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const user = (session as any)?.user;
  const [config, setConfig] = useState<any>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState("");
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const chat = useAIChat("PUBLIC", token);

  const loadConfig = useCallback(async () => {
    setConfigLoading(true);
    setConfigError("");
    const res = await aiApi("/ai/config/", {}, token);
    setConfigLoading(false);
    if (!res.ok) {
      setConfig(null);
      setConfigError("Circle AI is not available right now.");
      return;
    }
    setConfig(res.data);
  }, [token]);

  useEffect(() => { loadConfig(); }, [loadConfig]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [chat.messages, chat.sending]);

  const ready = Boolean(config?.ready);
  const hasMessages = chat.messages.length > 0;
  const suggestions: string[] = config?.suggestions?.PUBLIC || [];

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || chat.sending) return;
    setInput("");
    const ok = await chat.send(text);
    if (!ok) setInput(text);
  };

  const ask = async (text: string) => {
    if (chat.sending) return;
    await chat.send(text);
  };

  const displayName = String(
    user?.first_name || user?.firstName || user?.full_name || user?.fullName || user?.username || ""
  ).trim().split(/\s+/)[0];

  if (configLoading) {
    return (
      <div className="a6 att nh">
        <section className="a6m">
          <div className="a6w">
            <div className="v7-empty">Loading Circle AI…</div>
          </div>
        </section>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="a6 att nh">
        <section className="a6m">
          <div className="a6w">
            <div className="ob6" aria-hidden="true">
              <i className="r1"><b /></i>
              <i className="r2"><b /></i>
              <i className="r3"><b /></i>
              <span><SparkIcon /></span>
            </div>
            <h1>Circle AI</h1>
            <p className="lead mt8">
              {config?.reason === "switch_off"
                ? "Circle AI has not been switched on yet. Check back soon."
                : "Circle AI is not set up yet. Check back soon."}
            </p>
            <div className="row wrap g8 mt24" style={{ justifyContent: "center" }}>
              <Link href="/events" className="bt">Discover events</Link>
              <Link href="/" className="bt w2">Back home</Link>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className={`a6 att nh ${hasMessages ? "has" : ""}`}>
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
            <h1>{displayName ? `Where to next, ${displayName}?` : "Where to next?"}</h1>
            <p className="lead mt8">Events, tickets, votes &amp; people to meet.</p>

            <div className="a6f mt24">
              <form className="a6c" onSubmit={submit}>
                <input
                  ref={inputRef}
                  type="text"
                  placeholder="Ask me anything about your next event"
                  aria-label="Your message"
                  autoComplete="off"
                  maxLength={4000}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                />
                <div className="row g8" style={{ justifyContent: "flex-end" }}>
                  <AIMicButton onText={(t) => setInput((prev) => (prev ? `${prev} ${t}` : t))} />
                  <button type="submit" className="bt s sn6" aria-label="Send" disabled={chat.sending || !input.trim()}>
                    <Send className="i" />
                  </button>
                </div>
              </form>
              <p className="mu sm c mt8">Circle AI can make mistakes. Check before you approve.</p>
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
              <form className="a6c" onSubmit={submit}>
                <input
                  ref={inputRef}
                  type="text"
                  placeholder="Ask a follow-up"
                  aria-label="Your message"
                  autoComplete="off"
                  maxLength={4000}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                />
                <div className="row g8" style={{ justifyContent: "flex-end" }}>
                  <AIMicButton onText={(t) => setInput((prev) => (prev ? `${prev} ${t}` : t))} />
                  <button type="submit" className="bt s sn6" aria-label="Send" disabled={chat.sending || !input.trim()}>
                    <Send className="i" />
                  </button>
                </div>
              </form>
              <p className="mu sm c mt8">Circle AI can make mistakes. Check before you approve.</p>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
