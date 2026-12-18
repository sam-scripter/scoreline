// /offline: shown by the service worker (public/sw.js) when a page can't load
// because the phone has no connection. It must not need the database or a login,
// so it is a static page that the service worker stores when it installs.
import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { RetryButton } from "@/components/pwa";

export const metadata: Metadata = { title: "You're offline" };
export const dynamic = "force-static"; // built once at build time; no data, no cookies

export default function OfflinePage() {
  return (
    <AuthShell title="You're offline" intro="Scoreline needs a connection to show the latest numbers. Check your data or Wi-Fi and try again.">
      <RetryButton />
    </AuthShell>
  );
}
