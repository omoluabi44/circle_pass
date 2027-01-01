import { ContestManageClient } from "./ContestManageClient";

export default async function OrganizerVotingContestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ContestManageClient id={id} />;
}
