import { Metadata } from "next";
import EventClient from "./EventClient";
import { buildEventMetadata } from "@/lib/eventMetadata";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolvedParams = await params;
  return buildEventMetadata(resolvedParams.slug);
}

export default async function EventPage({ params }: Props) {
  const resolvedParams = await params;
  return (
    <div className="cp-public">
      <EventClient initialSlug={resolvedParams.slug} />
    </div>
  );
}
