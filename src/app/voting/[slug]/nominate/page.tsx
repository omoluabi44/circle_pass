import type { Metadata } from "next";
import { NominateClient } from "./NominateClient";

export const metadata: Metadata = {
  title: "Nominate",
  description: "Nominate yourself or somebody else for a CirclePass voting contest.",
};

export default async function VotingNominatePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <div className="cp-public">
      <NominateClient slug={slug} />
    </div>
  );
}
