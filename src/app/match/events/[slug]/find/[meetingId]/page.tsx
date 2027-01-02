import type { Metadata } from "next";
import { FindClient } from "./FindClient";

export const metadata: Metadata = {
  title: "Find them",
  description: "Two phones guide two people to each other at the event. Location is private and temporary.",
};

export default async function MatchFindPage({ params }: { params: Promise<{ slug: string; meetingId: string }> }) {
  const { slug, meetingId } = await params;
  return (
    <div className="cp-public">
      <FindClient slug={slug} meetingId={meetingId} />
    </div>
  );
}
