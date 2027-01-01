import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import AdminShell from "./AdminShell";

export const metadata: Metadata = {
  title: "Admin",
  description: "CirclePass platform administration.",
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session || (session.user as any)?.role !== "ADMIN") {
    redirect("/login");
  }

  return <AdminShell>{children}</AdminShell>;
}
