import type { Metadata } from "next";
import { ContestClient } from "./ContestClient";

export const metadata: Metadata = {
  title: "Voting contest",
  description: "Vote for your favourite nominee, see live results and share the contest on CirclePass.",
};

export default async function VotingContestPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <div className="cp-public">
      <ContestClient slug={slug} />
    </div>
  );
}
