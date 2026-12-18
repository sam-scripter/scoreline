/**
 * session.ts: logging in and out, and knowing who is logged in.
 *
 * On login we create a random token, put it in an httpOnly cookie (JavaScript
 * in the page can't read it, so a script injected into a page can't steal it),
 * and store only its SHA-256 hash in the sessions table. Every request looks
 * the hash up. Logging out deletes the row, which ends the session immediately
 * on the server, not just in the browser.
 */
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { sql } from "./db";
import { requestInfo } from "./request-info";

const COOKIE_NAME = "scoreline_session";

// How long a login lasts:
//  - "Remember me" ticked: 30 days. The cookie has an expiry date, so it survives
//    closing the browser or the installed app (PWA).
//  - Not ticked: the cookie has no expiry date (a "session cookie"), which the
//    browser deletes when it is fully closed; on the server it also ends after
//    12 hours, because phones and PWAs often keep the browser "open" for days.
const REMEMBER_DAYS = 30;
const SHORT_HOURS = 12;

export type CurrentUser = { id: string; email: string; phone: string; role: "user" | "admin" };

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Start a session for this user and set the cookie. Call only from a Server Action.
 * `remember` is the "Remember me" checkbox (see the lifetimes above).
 */
export async function createSession(userId: string, remember: boolean): Promise<void> {
  const token = randomBytes(32).toString("base64url"); // 256 random bits: unguessable
  const lifetimeMs = remember ? REMEMBER_DAYS * 24 * 60 * 60 * 1000 : SHORT_HOURS * 60 * 60 * 1000;
  const expires = new Date(Date.now() + lifetimeMs);
  const { ip, userAgent } = await requestInfo();

  await sql`
    INSERT INTO sessions (user_id, token_hash, expires_at, ip, user_agent, remember)
    VALUES (${userId}, ${hashToken(token)}, ${expires}, ${ip}, ${userAgent}, ${remember})`;

  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true, // not readable by JavaScript in the page
    secure: (process.env.APP_URL ?? "").startsWith("https://"), // HTTPS-only on the real site
    sameSite: "lax", // not sent with requests started by other websites (CSRF protection)
    path: "/",
    // With an expiry date the cookie outlives the browser; without one it is a session cookie.
    ...(remember ? { expires } : {}),
  });
}

/**
 * The logged-in user, or null. Wrapped in React's cache(), so however many
 * components ask during one page render, the database is queried once.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;
  const [user] = await sql<CurrentUser[]>`
    SELECT u.id, u.email, u.phone, u.role
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${hashToken(token)} AND s.expires_at > now()
      AND u.email IS NOT NULL`; // accounts from the old phone-only sign-up have no email and can't log in
  return user ?? null;
});

/** For pages that need a login: returns the user, or sends the visitor to /login. */
export async function requireUser(nextPath: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return user;
}

/** Log out this browser. Call only from a Server Action. */
export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (token) await sql`DELETE FROM sessions WHERE token_hash = ${hashToken(token)}`;
  store.delete(COOKIE_NAME);
}

/** Log out every browser of this user (used after a password reset). */
export async function destroyAllSessions(userId: string): Promise<void> {
  await sql`DELETE FROM sessions WHERE user_id = ${userId}`;
}
