import type { Metadata } from "next";
import { ComingSoonClient } from "./ComingSoonClient";

export const metadata: Metadata = {
  title: "Voting is coming",
  description: "Awards, contests, polls & nominations are coming to CirclePass. Leave your email and we will tell you when it opens.",
};

export default function ComingSoonPage() {
  return (
    <div className="cp-public">
      <ComingSoonClient />
    </div>
  );
}
