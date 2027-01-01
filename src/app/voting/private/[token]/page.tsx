import type { Metadata } from "next";
import { PrivateNomineeClient } from "./PrivateNomineeClient";

export const metadata: Metadata = {
  title: "Your nominee page",
  description: "Private nominee tools: copy your voting link, download flyers and manage your entry on CirclePass.",
  robots: { index: false, follow: false },
};

export default async function VotingPrivatePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div className="cp-public">
      <PrivateNomineeClient token={token} />
    </div>
  );
}
