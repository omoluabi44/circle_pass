"use client";

import { useEffect, useRef, useState } from "react";
import { Mic } from "lucide-react";

export default function AIMicButton({
  onText,
  className = "ib",
  label = "Speak",
}: {
  onText: (text: string) => void;
  className?: string;
  label?: string;
}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    const w = window as any;
    setSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    return () => {
      try { recognitionRef.current?.stop?.(); } catch { /* noop */ }
    };
  }, []);

  if (!supported) return null;

  const toggle = () => {
    if (listening) {
      try { recognitionRef.current?.stop?.(); } catch { /* noop */ }
      setListening(false);
      return;
    }
    const w = window as any;
    const Recognition = w.SpeechRecognition || w.webkitSpeechRecognition;
    try {
      const rec = new Recognition();
      rec.lang = "en-NG";
      rec.interimResults = false;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event: any) => {
        let text = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const part = event.results[i]?.[0]?.transcript || "";
          if (part) text += `${part} `;
        }
        const clean = text.trim();
        if (clean) onText(clean);
      };
      rec.onerror = () => {
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  return (
    <button
      type="button"
      className={`${className} ${listening ? "on" : "o"}`}
      aria-label={listening ? "Stop speaking" : label}
      aria-pressed={listening}
      title={listening ? "Stop listening" : "Speak instead of typing"}
      onClick={toggle}
    >
      <Mic className="i" />
    </button>
  );
}
