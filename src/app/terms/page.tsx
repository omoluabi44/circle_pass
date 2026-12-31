import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Terms & privacy",
  description: "CirclePass Terms of Service and Privacy Policy in short, plain words.",
};

export default async function TermsPage({ searchParams }: { searchParams?: Promise<{ tab?: string }> }) {
  const params = await searchParams;
  const initialTab = params?.tab === "privacy" ? "privacy" : "terms";
  return (
    <div className="cp-public">
      <LegalPage initialTab={initialTab} />
    </div>
  );
}
