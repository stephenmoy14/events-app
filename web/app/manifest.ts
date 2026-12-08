import type { MetadataRoute } from "next";

/** Lets people add the site to their home screen and open it like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Last Minute Planners",
    short_name: "Last Minute",
    description: "Things to do today and over the next two months in Chicago, New York and Rochester, refreshed every morning.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F5F8FA",
    theme_color: "#F5F8FA",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
