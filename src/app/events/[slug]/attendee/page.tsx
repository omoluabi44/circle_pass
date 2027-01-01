import type { Metadata } from "next";
import { AttendeeConferenceClient } from "./AttendeeConferenceClient";

export const metadata: Metadata = {
  title: "Your conference",
  description: "Your plan, what is on now, session questions, polls, slides and certificate on CirclePass.",
};

export default async function ConferenceAttendeePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <div className="cp-public">
      <AttendeeConferenceClient slug={slug} />
    </div>
  );
}
