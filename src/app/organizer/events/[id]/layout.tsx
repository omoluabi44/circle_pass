import Link from "next/link";
import EventManageNav from "./EventManageNav";

export default async function EventManageLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = await params;
  const id = resolvedParams.id;

  return (
    <div style={{ margin: "calc(clamp(18px,3.4vw,52px) * -1) calc(clamp(18px,3.4vw,52px) * -1) 0" }}>
      <div style={{ paddingInline: "clamp(18px,3.4vw,52px)", paddingTop: 18 }}>
        <Link className="back" href="/organizer/events">
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
          My events
        </Link>
      </div>
      <EventManageNav eventId={id} />
      <div style={{ padding: "18px clamp(18px,3.4vw,52px) 80px" }}>
        {children}
      </div>
    </div>
  );
}
