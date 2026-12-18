/**
 * format.ts: how numbers and dates look on the site. Pure, so pages and
 * browser components can share it.
 */

/** 0.634 -> "63%" */
export const pct = (p: number) => `${Math.round(p * 100)}%`;

/** Kick-off in Kenyan time: "Sat 20 Dec · 18:30". */
export function kickoff(d: Date | string, withDate = true): string {
  const date = new Date(d);
  const tz = "Africa/Nairobi";
  const day = date.toLocaleDateString("en-GB", { weekday: "short", timeZone: tz });
  const dm = date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: tz });
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz });
  return withDate ? `${day} ${dm} · ${time}` : `${day} ${time}`;
}

/** Long date: "24 Dec 2026". */
export const longDate = (d: Date | string) =>
  new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });
