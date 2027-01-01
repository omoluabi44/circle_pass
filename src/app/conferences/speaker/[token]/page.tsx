import type { Metadata } from "next";
import { SpeakerPageClient } from "./SpeakerPageClient";

export const metadata: Metadata = {
  title: "Speaker page",
  description: "Add your photo, bio and slides for a CirclePass conference.",
  robots: { index: false, follow: false },
};

export default async function SpeakerTokenPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div className="cp-public">
      <SpeakerPageClient token={token} />
    </div>
  );
}
