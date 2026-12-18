"use client";
/**
 * theme-controls.tsx: the moon/sun button in the headers, and the
 * System / Light / Dark choice on the account page.
 *
 * Both change <html data-theme> straight away (globals.css does the rest) and
 * save the choice in a cookie for a year, which the server reads on the next
 * page load (lib/theme.ts). The cookie is not httpOnly on purpose: it holds
 * only a colour preference, and the browser needs to write it.
 */
import { useState, useSyncExternalStore } from "react";

type Theme = "system" | "light" | "dark";

function save(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.cookie = `scoreline_theme=${theme}; path=/; max-age=31536000; samesite=lax`;
  window.dispatchEvent(new Event("scoreline-theme")); // tell every theme control on the page
}

/**
 * useSyncExternalStore: React's way to read something that lives outside React
 * (here: the html attribute and the device setting) and re-render when it changes.
 * On the server there is no document, so the server snapshot is null.
 */
function subscribe(onChange: () => void) {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", onChange);
  window.addEventListener("scoreline-theme", onChange);
  return () => { mq.removeEventListener("change", onChange); window.removeEventListener("scoreline-theme", onChange); };
}

/** What the person actually sees now: "system" resolved to light or dark. */
function resolved(): "light" | "dark" {
  const t = document.documentElement.dataset.theme;
  if (t === "light" || t === "dark") return t;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeToggle() {
  // null while rendering on the server (no device to ask); the moon shows until the browser takes over.
  const shown = useSyncExternalStore(subscribe, resolved, () => null);
  const next = shown === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      onClick={() => save(next)}
      aria-label={`Switch to ${next} theme`}
      className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-tile text-ink"
    >
      {shown === "dark" ? (
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
      ) : (
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
      )}
    </button>
  );
}

export function ThemeChoice({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState<Theme>(initial);
  const options: [Theme, string][] = [["system", "System"], ["light", "Light"], ["dark", "Dark"]];
  return (
    <div role="group" aria-label="Theme" className="grid grid-cols-3 gap-1 rounded-full border border-line p-1">
      {options.map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={theme === value}
          onClick={() => { save(value); setTheme(value); }}
          className={`min-h-11 rounded-full text-sm font-semibold ${theme === value ? "bg-solid text-solid-ink" : "text-ink"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
