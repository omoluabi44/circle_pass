import type { Metadata } from "next";
import OrganizerShell from "./OrganizerShell";

export const metadata: Metadata = {
  title: "Organiser Dashboard",
  description: "Create events, sell tickets, manage attendees and run PassControl from CirclePass.",
};

export default function OrganizerLayout({ children }: { children: React.ReactNode }) {
  return <OrganizerShell>{children}</OrganizerShell>;
}