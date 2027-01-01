import type { Metadata } from "next";
import { NomineeClient } from "./NomineeClient";

export const metadata: Metadata = {
  title: "Nominee",
  description: "Meet this nominee, vote for them and share their flyer on CirclePass.",
};

export default async function VotingNomineePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="cp-public">
      <NomineeClient id={id} />
    </div>
  );
}
