import type { Metadata } from "next";
import AIPublicClient from "./AIPublicClient";

export const metadata: Metadata = {
  title: "Circle AI",
  description: "Ask Circle AI to find events, check your tickets and help you plan your next experience on CirclePass.",
};

export default function CircleAIPage() {
  return (
    <div className="cp-public">
      <main className="pgin">
        <div className="w a6p">
          <AIPublicClient />
        </div>
      </main>
    </div>
  );
}
