"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "@/context/AuthContext";
import { captureSourceFromUrl, getVisitorId, identifyVisitor } from "@/lib/tracking";

/**
 * Mounted once in the root layout: gives every browser an anonymous visitor
 * ID, records tagged ?src= links and links the visitor to an account on login.
 */
export function TrackingProvider() {
  const pathname = usePathname();
  const { data: session } = useSession();

  useEffect(() => {
    captureSourceFromUrl();
    getVisitorId();
  }, [pathname]);

  useEffect(() => {
    const token = (session as any)?.accessToken;
    if (session?.user && token) {
      identifyVisitor(token);
    }
  }, [session?.user?.id, (session as any)?.accessToken]);

  return null;
}
