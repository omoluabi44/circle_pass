import type { Metadata } from "next";
import { VotingClient } from "./VotingClient";

export const metadata: Metadata = {
  title: "Voting & nominations",
  description: "Vote for your favourites or enter a contest on CirclePass. Awards, pageants, polls, nominations and flyers.",
};

export default function VotingPage() {
  return (
    <div className="cp-public">
      <VotingClient />
    </div>
  );
}
