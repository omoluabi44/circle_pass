"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";

export function AddToHomeScreen() {
  const [promptEvent, setPromptEvent] = useState<any>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e);
    };
    window.addEventListener("beforeinstallprompt", handler);
    const installed = () => setPromptEvent(null);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  if (!promptEvent) return null;

  const install = async () => {
    try {
      promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice?.outcome === "accepted") setPromptEvent(null);
    } catch {
      setPromptEvent(null);
    }
  };

  return (
    <button
      type="button"
      onClick={install}
      title="Add CirclePass to your Home Screen"
      aria-label="Add CirclePass to your Home Screen"
      className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-border bg-background text-foreground text-xs font-bold hover:bg-secondary transition-colors"
    >
      <Download className="w-4 h-4 text-primary" />
      <span className="hidden sm:inline">Install app</span>
    </button>
  );
}
