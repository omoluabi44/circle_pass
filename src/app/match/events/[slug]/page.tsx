import type { Metadata } from "next";
import { MatchHubClient } from "./MatchHubClient";

export const metadata: Metadata = {
  title: "Circle Match",
  description: "Meet people going to the same event, connect when you both say yes, and meet safely on the day.",
};

export default async function MatchEventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <div className="cp-public">
      <MatchHubClient slug={slug} />
    </div>
  );
}
