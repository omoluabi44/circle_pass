"use client";

import { TeamManagement } from "@/components/checkin/TeamManagement";

export default function OrganizerTeamPage() {
  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-6">
      <header>
        <h1 className="text-2xl md:text-3xl font-bold text-foreground">Team</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Invite co-hosts and scanners who help across all your events, or assign them to one event.
          Owners keep control of withdrawals, bank details, refunds, deleting events and removing team members.
        </p>
      </header>
      <TeamManagement />
    </div>
  );
}