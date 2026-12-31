import { DiscoverClient } from "./DiscoverClient";

export const metadata = {
  title: "Discover events",
  description: "Discover events, festivals, parties and conferences happening around Nigeria.",
};

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const resolved = await searchParams;
  const initialParams: Record<string, string> = {};
  Object.entries(resolved).forEach(([key, value]) => {
    if (typeof value === "string") initialParams[key] = value;
  });
  return (
    <div className="cp-public">
      <DiscoverClient initialParams={initialParams} />
    </div>
  );
}
