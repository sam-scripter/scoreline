/**
 * email.ts: checking and tidying email addresses typed into forms.
 *
 * Used by the sign-up, login and password-reset actions (app/actions/auth.ts).
 * Every address is stored and compared in one form (trimmed, lower case), so
 * "Sam@Example.com " and "sam@example.com" are the same account.
 */

/**
 * Returns the address in its stored form, or null if it doesn't look like an email.
 * Deliberately loose (something@something.something): strict email regexes reject
 * real addresses, and the only true test is sending mail to it.
 */
export function normalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (email.length > 254) return null; // the longest address the email standard allows
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/** "sam@example.com" -> "s••@example.com", for showing an address without exposing it fully. */
export function maskEmail(email: string): string {
  const [name, domain] = email.split("@");
  return `${name.slice(0, 1)}${"•".repeat(Math.min(Math.max(name.length - 1, 2), 6))}@${domain}`;
}
