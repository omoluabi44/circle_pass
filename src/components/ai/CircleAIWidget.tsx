"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Plus, Send, X } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import { aiApi } from "@/lib/ai";
import { AIMessageList, AISuggestionButton, useAIChat } from "./AIChatCore";
import AIMicButton from "./AIMicButton";
import { SparkIcon } from "./AIActionCard";

export default function CircleAIWidget() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [config, setConfig] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const chat = useAIChat("PUBLIC", token);

  const loadConfig = useCallback(async () => {
    const res = await aiApi("/ai/config/", {}, token);
    if (res.ok) setConfig(res.data);
    else setConfig(null);
  }, [token]);

  useEffect(() => { loadConfig(); }, [loadConfig]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [chat.messages, chat.sending, open]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  if (pathname.startsWith("/ai")) return null;
  if (!config?.ready) return null;

  const suggestions: string[] = config?.suggestions?.PUBLIC || [];

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || chat.sending) return;
    setInput("");
    const ok = await chat.send(text);
    if (!ok) setInput(text);
  };

  const askSuggestion = async (text: string) => {
    if (chat.sending) return;
    await chat.send(text);
  };

  return (
    <div className="cp-public">
      <div id="fai" className={open ? "op" : ""} aria-live="polite">
      {open ? (
        <section className="faip" role="dialog" aria-label="Circle AI">
          <header>
            <span className="aiv"><SparkIcon /></span>
            <b>Circle AI</b>
            {chat.chatId && (
              <button type="button" className="ib" aria-label="New chat" title="New chat" onClick={chat.newChat}>
                <Plus className="i" />
              </button>
            )}
            <button type="button" className="ib" aria-label="Close Circle AI" onClick={() => setOpen(false)}>
              <X className="i" />
            </button>
          </header>
          <div className="fail" ref={scrollRef}>
            {chat.messages.length === 0 ? (
              <>
                <p style={{ fontSize: 19, fontWeight: 600, letterSpacing: "-.02em" }}>How can I help?</p>
                <div className="col g8 mt12" style={{ display: "grid", gap: 8 }}>
                  {suggestions.map((s) => (
                    <AISuggestionButton key={s} label={s} disabled={chat.sending} onClick={() => askSuggestion(s)} />
                  ))}
                </div>
              </>
            ) : (
              <AIMessageList
                messages={chat.messages}
                token={token}
                onActionUpdated={chat.updateAction}
                sending={chat.sending}
                compact
              />
            )}
            {chat.error && <div className="v7-err" role="alert">{chat.error}</div>}
          </div>
          <form className="aiin" onSubmit={submit}>
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask anything"
              aria-label="Your question"
              autoComplete="off"
              maxLength={4000}
            />
            <AIMicButton onText={(t) => setInput((prev) => (prev ? `${prev} ${t}` : t))} />
            <button type="submit" className="bt s" aria-label="Send" disabled={chat.sending || !input.trim()}>
              <Send className="i" />
            </button>
          </form>
          <div className="row sb sm" style={{ padding: "0 18px 10px" }}>
            <Link className="lk sm" href="/ai" onClick={() => setOpen(false)}>Open full page</Link>
          </div>
        </section>
      ) : (
        <button type="button" className="faib" aria-label="Open Circle AI" onClick={() => setOpen(true)}>
          <i><SparkIcon /></i>
          <span>Circle AI</span>
        </button>
      )}
      </div>
    </div>
  );
}
