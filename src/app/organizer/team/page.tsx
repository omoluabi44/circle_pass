"use client";

import { TeamManagement } from "@/components/checkin/TeamManagement";

export default function OrganizerTeamPage() {
  return (
    <>
      <div>
        <h1>Team</h1>
        <p className="mu mt4">
          Invite co-hosts and scanners who help across all your events, or assign them to one event. Owners keep control of withdrawals, bank details, refunds, deleting events and removing team members.
        </p>
      </div>
      <div className="mt24">
        <TeamManagement />
      </div>
    </>
  );
}
