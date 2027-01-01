import type { Metadata } from "next";
import { AcceptClient } from "./AcceptClient";

export const metadata: Metadata = {
  title: "Nomination invite",
  description: "Accept or decline a CirclePass contest nomination.",
};

export default async function VotingAcceptPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div className="cp-public">
      <AcceptClient token={token} />
    </div>
  );
}
