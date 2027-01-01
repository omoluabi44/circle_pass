import type { Metadata } from "next";
import { SessionLiveClient } from "./SessionLiveClient";

export const metadata: Metadata = {
  title: "Session",
  description: "Ask a question, vote in the live poll and follow a conference session on CirclePass.",
};

export default async function SessionLivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="cp-public">
      <SessionLiveClient id={id} />
    </div>
  );
}
