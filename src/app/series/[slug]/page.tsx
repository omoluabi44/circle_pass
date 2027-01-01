import type { Metadata } from "next";
import { SeriesClient } from "./SeriesClient";

export const metadata: Metadata = {
  title: "Recurring event dates",
  description: "See every date for a recurring CirclePass event and pick the one that works for you.",
};

export default async function SeriesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <div className="cp-public">
      <SeriesClient slug={slug} />
    </div>
  );
}
