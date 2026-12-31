import type { Metadata } from "next";
import { HowItWorksClient } from "./HowItWorksClient";

export const metadata: Metadata = {
  title: "For organisers",
  description: "Sell tickets, run votes, check people in and withdraw your money, all in one place. Create your page and start selling with CirclePass.",
};

export default function HowItWorksPage() {
  return (
    <div className="cp-public">
      <HowItWorksClient />
    </div>
  );
}
