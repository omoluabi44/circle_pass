import { getSession } from "@/lib/auth";
import { getOrganizerEvents } from "@/lib/api/events";
import { redirect } from "next/navigation";
import { EventsListClient } from "./EventsListClient";

export default async function EventsPage() {
  const session = await getSession();
  if (!session || !session.accessToken) redirect("/login");

  let events: any[] = [];
  try {
    const data = await getOrganizerEvents(session.accessToken);
    events = Array.isArray(data) ? data : (data?.results || []);
  } catch (error) {
    console.error("Failed to load events", error);
  }

  return <EventsListClient events={events} token={session.accessToken} />;
}
