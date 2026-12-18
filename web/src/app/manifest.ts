/**
 * manifest.ts: the web app manifest (served at /manifest.webmanifest).
 *
 * This is what makes Scoreline installable: browsers read it to show
 * "Add to Home screen" / "Install app", and use it for the app's name, icon,
 * colours and first screen once installed. Next.js links it from every page.
 */
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Scoreline: football probabilities",
    short_name: "Scoreline",
    description: "Football match probabilities from a statistical model, with an open track record.",
    id: "/",
    start_url: "/matches", // logged-out people are sent to /login?next=/matches, then come back
    scope: "/",
    display: "standalone", // opens in its own window, without the browser's address bar
    orientation: "portrait",
    background_color: "#F6F8FB", // the splash screen while the app starts
    theme_color: "#0F172A",
    categories: ["sports"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      // Android shapes "maskable" icons itself (circle, squircle...); the mark sits inside its safe zone.
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "This week's matches", url: "/matches" },
      { name: "Predict a match", url: "/predict" },
    ],
  };
}
