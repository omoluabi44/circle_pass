import type { Metadata } from "next";
import { getEventBySlug } from "@/lib/api/events";

type Props = {
  params: Promise<{ slug: string }>;
  children: React.ReactNode;
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const event = await getEventBySlug(slug);
    if (event?.title) {
      return {
        title: { absolute: `Checkout | ${event.title}` },
        description: "Complete your ticket order securely on CirclePass.",
      };
    }
  } catch {}
  return {
    title: { absolute: "Checkout | CirclePass" },
    description: "Complete your ticket order securely on CirclePass.",
  };
}

export default function CheckoutLayout({ children }: Props) {
  return children;
}
