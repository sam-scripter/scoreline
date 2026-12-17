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
const SESSION_DAYS = 30;

export type CurrentUser = { id: string; phone: string; role: "user" | "admin" };

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Start a session for this user and set the cookie. Call only from a Server Action. */
export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url"); // 256 random bits: unguessable
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const { ip, userAgent } = await requestInfo();

  await sql`
    INSERT INTO sessions (user_id, token_hash, expires_at, ip, user_agent)
    VALUES (${userId}, ${hashToken(token)}, ${expires}, ${ip}, ${userAgent})`;

  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true, // not readable by JavaScript in the page
    secure: (process.env.APP_URL ?? "").startsWith("https://"), // HTTPS-only on the real site
    sameSite: "lax", // not sent with requests started by other websites (CSRF protection)
    path: "/",
    expires,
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
    SELECT u.id, u.phone, u.role
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${hashToken(token)} AND s.expires_at > now()`;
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
