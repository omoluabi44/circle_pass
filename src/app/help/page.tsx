import type { Metadata } from "next";
import { HelpClient } from "./HelpClient";

export const metadata: Metadata = {
  title: "Help",
  description: "Guides, answers and a way to reach CirclePass support.",
};

export default function HelpPage() {
  return (
    <div className="cp-public">
      <HelpClient />
    </div>
  );
}
