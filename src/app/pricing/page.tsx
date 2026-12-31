import { PricingClient } from "./PricingClient";

export const metadata = {
  title: "Pricing",
  description: "5% on paid tickets, 7% on paid votes & nominations, free when it is free. Payment processing is included.",
  alternates: { canonical: "https://thecirclepass.com/pricing" },
};

export default function PricingPage() {
  return (
    <div className="cp-public">
      <PricingClient />
    </div>
  );
}
