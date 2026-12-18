/**
 * theme.ts: which colour theme to render, from the "scoreline_theme" cookie.
 *
 * Used by app/layout.tsx to set <html data-theme="..."> on the server, so the
 * page arrives in the right colours (no white flash before dark loads).
 * The cookie is written in the browser by components/theme-controls.tsx.
 *   system (default): follow the device's light/dark setting
 *   light / dark: the person's own choice, remembered for a year
 */
import "server-only";
import { cookies } from "next/headers";

export type Theme = "system" | "light" | "dark";
export const THEME_COOKIE = "scoreline_theme";

export async function getTheme(): Promise<Theme> {
  const v = (await cookies()).get(THEME_COOKIE)?.value;
  return v === "light" || v === "dark" ? v : "system";
}
