import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CirclePass",
    short_name: "CirclePass",
    description: "Your Pass to the Next Experience. Discover events, buy tickets and manage your passes.",
    start_url: "/",
    display: "standalone",
    background_color: "#F9FAFB",
    theme_color: "#6366f1",
    icons: [
      { src: "/logo.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/logo.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
