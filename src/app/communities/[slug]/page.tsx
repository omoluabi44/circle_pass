import type { Metadata } from "next";
import { CommunityClient } from "./CommunityClient";

export const metadata: Metadata = {
  title: "Community",
  description: "A CirclePass club or group that meets again and again. Join and see upcoming meet-ups.",
};

export default async function CommunityPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <div className="cp-public">
      <CommunityClient slug={slug} />
    </div>
  );
}
