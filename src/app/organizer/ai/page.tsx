import type { Metadata } from "next";
import AIOrganizerClient from "./AIOrganizerClient";

export const metadata: Metadata = {
  title: "Circle AI",
  description: "Ask Circle AI about your sales, events, tickets and more — with approval before anything changes.",
};

export default function OrganizerAIPage() {
  return <AIOrganizerClient />;
}
