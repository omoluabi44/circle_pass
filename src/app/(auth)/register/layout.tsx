import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create Account",
  description: "Create your CirclePass account to discover events, buy tickets or host your own event.",
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return children;
}