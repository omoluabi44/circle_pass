import { getSession } from "@/lib/auth";
import { getOrganizerEvents, submitEvent } from "@/lib/api/events";
import Link from "next/link";
import { PlusCircle, AlertCircle, CheckCircle, Clock } from "lucide-react";
import { redirect } from "next/navigation";
import { EventImage } from "@/components/ui/EventImage";
import { DuplicateEventButton } from "@/components/organizer/DuplicateEventButton";

export default async function EventsPage() {
  const session = await getSession();
  if (!session || !session.accessToken) {
    redirect('/login');
  }

  let events = [];
  try {
    events = await getOrganizerEvents(session.accessToken);
  } catch (error) {
    console.error("Failed to load events", error);
  }

  const displayStatus = (status: string) => {
    switch ((status || "").toUpperCase()) {
      case "PUBLISHED":
      case "LIVE":
        return "Published";
      case "COMPLETED":
      case "ARCHIVED":
        return "Completed";
      case "CANCELLED":
        return "Cancelled";
      default:
        return "Draft";
    }
  };

  const statusIcon = (status: string) => {
    const label = displayStatus(status);
    if (label === "Published") return <CheckCircle className="w-5 h-5 text-success" />;
    if (label === "Completed") return <CheckCircle className="w-5 h-5 text-primary" />;
    if (label === "Cancelled") return <AlertCircle className="w-5 h-5 text-destructive" />;
    return <Clock className="w-5 h-5 text-warning" />;
  };

  const lagosDate = (value: string) =>
    value ? new Date(value).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" }) : "Date TBA";
  const lagosTime = (value: string) =>
    value ? `${new Date(value).toLocaleTimeString("en-NG", { timeZone: "Africa/Lagos", hour: "numeric", minute: "2-digit", hour12: true })} WAT` : "";

  return (
    <div className="p-8 max-w-6xl mx-auto flex flex-col">
      <header className="mb-8 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground capitalize">Events</h1>
          <p className="text-muted-foreground mt-2">Manage your events and track their status.</p>
        </div>
        <Link href="/organizer/events/create" className="bg-primary text-primary-foreground px-4 py-2 rounded-lg hover:bg-primary transition flex items-center gap-2 font-medium">
          <PlusCircle className="w-5 h-5" />
          Create Event
        </Link>
      </header>

      {events.length === 0 ? (
        <div className="flex-1 border-2 border-dashed border-border rounded-xl flex flex-col items-center justify-center p-12 text-center bg-secondary/50 min-h-[400px]">
          <div className="w-16 h-16 bg-primary/10 text-primary rounded-full flex items-center justify-center mb-4">
            <PlusCircle className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold text-foreground mb-2">No Events Yet</h2>
          <p className="text-muted-foreground max-w-md mx-auto mb-6">
            You haven't created any events. Click the button above to create your first event.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile View: Card Layout */}
          <div className="md:hidden flex flex-col gap-4">
            {events.map((event: any) => (
              <div key={event.id} className="bg-card border border-border rounded-xl p-4 shadow-sm flex flex-col gap-3">
                <div className="flex justify-between items-start gap-2">
                  <div className="min-w-0">
                    <h3 className="font-bold text-foreground text-lg leading-tight">{event.title}</h3>
                    <p className="text-xs text-muted-foreground truncate max-w-[200px] mt-1">{event.description || 'No description'}</p>
                  </div>
                  <div className="flex items-center gap-1.5 bg-secondary/80 px-2.5 py-1 rounded-full shrink-0">
                    {statusIcon(event.status)}
                    <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                      {displayStatus(event.status)}
                    </span>
                  </div>
                </div>

                {event.cover_image ? (
                  <div className="h-36 w-full rounded-lg overflow-hidden bg-secondary relative">
                    <EventImage src={event.cover_image} alt={event.title} sizes="(max-width: 768px) 100vw, 400px" />
                  </div>
                ) : (
                  <div className="h-36 w-full rounded-lg border border-dashed border-border bg-secondary/40 flex flex-col items-center justify-center gap-2 text-center px-3">
                    <p className="text-xs font-medium text-muted-foreground">No flyer uploaded</p>
                    <Link
                      href={`/organizer/events/${event.id}/edit`}
                      className="text-xs font-bold text-primary border border-primary/30 bg-primary/10 px-3 py-1.5 rounded-lg"
                    >
                      Upload Flyer
                    </Link>
                  </div>
                )}
                
                <div className="flex items-center justify-between mt-2 pt-3 border-t border-border/50 gap-2">
                  <div className="text-xs text-muted-foreground font-medium">
                    <span className="block text-foreground">{lagosDate(event.start_time)}</span>
                    <span>{lagosTime(event.start_time)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <DuplicateEventButton eventId={event.id} eventTitle={event.title} token={session.accessToken} compact />
                    <Link 
                      href={`/organizer/events/${event.id}`} 
                      className="bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground px-4 py-2 rounded-lg text-sm font-bold transition-colors"
                    >
                      Manage Event
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop View: Table Layout */}
          <div className="hidden md:block bg-background rounded-xl shadow-sm border border-border overflow-hidden overflow-y-auto max-h-[70vh] custom-scrollbar">
            <table className="w-full text-left">
              <thead className="bg-secondary border-b border-border sticky top-0 z-10">
                <tr>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground">Event Details</th>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground">Status</th>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground">Timing</th>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {events.map((event: any) => (
                  <tr key={event.id} className="hover:bg-secondary/50 transition">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        {event.cover_image ? (
                          <div className="relative w-12 h-15 aspect-[4/5] rounded-md border border-border overflow-hidden shrink-0 bg-muted">
                            <EventImage src={event.cover_image} alt={event.title} sizes="48px" />
                          </div>
                        ) : (
                          <div className="w-24 rounded-md border border-dashed border-border bg-secondary/40 p-1.5 text-center shrink-0">
                            <p className="text-[10px] font-medium text-muted-foreground leading-tight">No flyer uploaded</p>
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground">{event.title}</p>
                          <p className="text-sm text-muted-foreground truncate max-w-xs">{event.description || 'No description'}</p>
                          {!event.cover_image && (
                            <Link href={`/organizer/events/${event.id}/edit`} className="text-xs font-bold text-primary hover:underline mt-1 inline-block">
                              Upload Flyer
                            </Link>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        {statusIcon(event.status)}
                        <span className="text-sm font-medium text-muted-foreground">
                          {displayStatus(event.status)}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-muted-foreground">
                      <div>{lagosDate(event.start_time)}</div>
                      <div className="text-muted-foreground">{lagosTime(event.start_time)}</div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="inline-flex items-center gap-2 justify-end">
                        <DuplicateEventButton eventId={event.id} eventTitle={event.title} token={session.accessToken} compact />
                        <Link href={`/organizer/events/${event.id}`} className="text-primary hover:text-primary/80 font-bold bg-primary/10 px-4 py-2 rounded-lg transition-colors inline-block">
                          Manage
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
