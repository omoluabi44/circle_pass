import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How BIG CIRCLE BG (operating as CirclePass) collects, uses, protects and retains your personal information.",
};

export default async function PrivacyPolicyPage({ searchParams }: { searchParams?: Promise<{ tab?: string }> }) {
  const params = await searchParams;
  const initialTab = params?.tab === "terms" ? "terms" : "privacy";
  return (
    <div className="cp-public">
      <LegalPage initialTab={initialTab} />
    </div>
  );
}
