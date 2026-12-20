"use client";

import { useParams } from "next/navigation";
import { TeamManagement } from "@/components/checkin/TeamManagement";

export default function EventTeamPage() {
  const params = useParams();
  const eventId = params?.id as string;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-foreground">Team</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Co-hosts can help manage this event. Scanners only get PassControl and cannot see sales, money or contact data.
        </p>
      </header>
      <TeamManagement eventId={eventId} />
    </div>
  );
}