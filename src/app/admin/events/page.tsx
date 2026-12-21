import { getSession } from "@/lib/auth";
import { getAdminEvents } from "@/lib/api/admin";
import { redirect } from "next/navigation";
import Link from "next/link";
import { formatLagosDate } from "@/lib/time";
import ClientEventButtons from "./ClientEventButtons";
// No date-fns needed

export default async function AdminEventsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await getSession();
  if (!session || !session.accessToken || session.user?.role !== "ADMIN") {
    redirect("/login");
  }

  let events = [];
  try {
    events = await getAdminEvents(session.accessToken);
  } catch (err) {
    console.error(err);
  }

  const params = await searchParams;
  const tab = (params.tab || "all").toLowerCase();
  let filteredEvents = events;
  if (tab === "draft") {
    filteredEvents = events.filter((e: any) => e.status === "DRAFT");
  } else if (tab === "live") {
    filteredEvents = events.filter((e: any) => e.status === "PUBLISHED" || e.status === "LIVE");
  } else if (tab === "completed") {
    filteredEvents = events.filter((e: any) => e.status === "COMPLETED");
  } else if (tab === "cancelled") {
    filteredEvents = events.filter((e: any) => e.status === "CANCELLED");
  }

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      <header className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
        <div>
          <h1 className="text-3xl font-bold mb-2">Event Management</h1>
          <p className="text-muted-foreground">Manage all events on CirclePass: review, hide, feature, cancel or download flyers.</p>
        </div>
      </header>

      <div className="flex gap-2 border-b border-border pb-2">
        <Link 
          href="/admin/events?tab=all" 
          className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === 'all' ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'}`}
        >
          All Events
        </Link>
        <Link 
          href="/admin/events?tab=live" 
          className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === 'live' ? 'bg-success text-white' : 'hover:bg-secondary'}`}
        >
          Published
        </Link>
        <Link
          href="/admin/events?tab=draft"
          className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === 'draft' ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'}`}
        >
          Draft
        </Link>
        <Link
          href="/admin/events?tab=completed"
          className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === 'completed' ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'}`}
        >
          Completed
        </Link>
        <Link
          href="/admin/events?tab=cancelled"
          className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === 'cancelled' ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'}`}
        >
          Cancelled
        </Link>
      </div>

      <div className="bg-background border border-border rounded-xl shadow-sm overflow-hidden overflow-x-auto">
        {filteredEvents.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">No events found for this filter.</div>
        ) : (
          <table className="w-full text-sm text-left">
            <thead className="bg-muted text-muted-foreground font-bold text-xs uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Event Name</th>
                <th className="px-4 py-3">Organiser</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredEvents.map((e: any) => (
                <tr key={e.id} className="hover:bg-secondary transition-colors">
                  <td className="px-4 py-3 font-medium text-foreground">
                    <Link href={`/e/${e.slug || e.id}`} target="_blank" className="hover:text-primary hover:underline">
                      {e.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{e.organizer_name}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {e.start_time ? formatLagosDate(e.start_time) : "TBD"}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                      (e.status === 'PUBLISHED' || e.status === 'LIVE') ? 'bg-success/10 text-success' :
                      e.status === 'COMPLETED' ? 'bg-secondary text-foreground' :
                      e.status === 'CANCELLED' ? 'bg-destructive/10 text-destructive' :
                      'bg-primary/10 text-primary'
                    }`}>
                      {e.status === 'LIVE' ? 'PUBLISHED' : e.status}
                    </span>
                    {e.is_hidden && (
                      <span className="ml-1 px-2 py-1 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-600">HIDDEN</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right flex items-center justify-end h-full min-h-[3.5rem] gap-2">
                    <Link href={`/admin/events/${e.id}/edit`} className="px-3 py-1.5 bg-primary/10 text-primary hover:bg-primary/20 text-xs font-bold rounded-lg transition-colors">
                      Edit
                    </Link>
                    <Link href={`/e/${e.slug || e.id}`} target="_blank" className="px-3 py-1.5 bg-secondary text-foreground text-xs font-bold rounded-lg hover:bg-secondary/80 transition-colors">
                      View
                    </Link>
                    {e.cover_image && (
                      <a href={e.cover_image} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 bg-secondary text-foreground text-xs font-bold rounded-lg hover:bg-secondary/80 transition-colors">
                        Flyer
                      </a>
                    )}
                    {session.accessToken && (
                      <ClientEventButtons 
                        id={e.id} 
                        token={session.accessToken} 
                        status={e.status} 
                        title={e.title}
                        organizerName={e.organizer_name}
                        isHidden={Boolean(e.is_hidden)}
                        slug={e.slug}
                        coverImage={e.cover_image || ""}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
