/**
 * api.ts: small helpers shared by the JSON API routes (app/api/...).
 *
 * The API serves the same data as the pages, for the PWA and for the browser
 * code that polls custom predictions. It uses the same login cookie, so a
 * route just asks "who is this?" and answers 401 if nobody is logged in.
 */
import "server-only";
import { getAccess, type Access } from "./access";
import { getCurrentUser, type CurrentUser } from "./session";

/** JSON response that is never cached: answers depend on who is asking. */
export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

/** The logged-in user and their access, or a 401 response to return as-is. */
export async function apiUser(): Promise<{ user: CurrentUser; access: Access } | Response> {
  const user = await getCurrentUser();
  if (!user) return json({ error: "Please log in." }, 401);
  return { user, access: await getAccess(user.id) };
}

/**
 * For POST routes: true if the request came from our own site.
 * Browsers always send Origin on POST. Our session cookie is SameSite=lax, which
 * already stops most cross-site requests; this check closes the rest.
 */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
