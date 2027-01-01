import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { API_URL } from "@/lib/api/config";
import { ComingSoonClient } from "./ComingSoonClient";

export const metadata: Metadata = {
  title: "Voting is coming",
  description: "Awards, contests, polls & nominations are coming to CirclePass. Leave your email and we will tell you when it opens.",
};

export const dynamic = "force-dynamic";

export default async function ComingSoonPage() {
  let enabled = false;
  try {
    const res = await fetch(`${API_URL}/voting/config/`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      enabled = Boolean(data?.enabled);
    }
  } catch {
    enabled = false;
  }
  if (enabled) redirect("/voting");
  return (
    <div className="cp-public">
      <ComingSoonClient />
    </div>
  );
}
