import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Checkout",
  description: "Complete your ticket order securely on CirclePass.",
};

export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return children;
}
