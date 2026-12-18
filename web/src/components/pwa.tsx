"use client";
/**
 * pwa.tsx: the browser-side pieces of the installable app.
 *  - RegisterServiceWorker: starts public/sw.js (in the root layout, every page).
 *  - InstallApp: an "Install the app" card on the account page.
 *  - RetryButton: on the offline page.
 */
import { useEffect, useState } from "react";
import { btn, btnGhost } from "./bits";

export function RegisterServiceWorker() {
  useEffect(() => {
    // Only in the built app: in `next dev` a worker would serve stale code while you edit.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    // updateViaCache "none": always check the server for a new sw.js (see the headers in next.config.ts).
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Registration can fail (private browsing, old browsers): the site still works, just not offline.
    });
  }, []);
  return null;
}

/** The event Chrome/Edge/Android fire when the site can be installed (not in TypeScript's built-in types). */
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

export function InstallApp() {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [state, setState] = useState<"unknown" | "installed" | "ios" | "other">("unknown");

  useEffect(() => {
    // Work out what to offer once we're in the browser. setState runs in
    // callbacks here (a timer and events), never directly in the effect body.
    const standalone = window.matchMedia("(display-mode: standalone)").matches;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const t = setTimeout(() => setState(standalone ? "installed" : ios ? "ios" : "other"), 0);
    const onPrompt = (e: Event) => { e.preventDefault(); setEvent(e as InstallEvent); };
    const onInstalled = () => { setEvent(null); setState("installed"); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { clearTimeout(t); window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  if (state === "unknown" || state === "installed") return null;
  return (
    <section aria-labelledby="install-h" className="glass flex flex-col gap-3 rounded-3xl p-5 sm:p-6">
      <h2 id="install-h" className="text-[17px] font-semibold">Install the app</h2>
      <p className="text-sm text-muted">Open Scoreline from your home screen like any other app. It takes no space in your app store and updates itself.</p>
      {event ? (
        <button type="button" className={btn} onClick={async () => { await event.prompt(); setEvent(null); }}>Install Scoreline</button>
      ) : state === "ios" ? (
        <p className="text-sm">In Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.</p>
      ) : (
        <p className="text-sm">In your browser&apos;s menu, choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
      )}
    </section>
  );
}

export function RetryButton() {
  return <button type="button" className={`${btnGhost} w-full`} onClick={() => window.location.reload()}>Try again</button>;
}
