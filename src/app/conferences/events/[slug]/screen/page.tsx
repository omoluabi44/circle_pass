import type { Metadata } from "next";
import { BigScreenClient } from "./BigScreenClient";

export const metadata: Metadata = {
  title: "Big screen",
  description: "Live questions, polls and what is on now at a CirclePass conference.",
};

export default async function ConferenceScreenPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <div className="cp-public cf-screen-body">
      <BigScreenClient slug={slug} />
    </div>
  );
}
