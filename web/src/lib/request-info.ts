/**
 * request-info.ts: who is making this request (for rate limits and the sessions table).
 *
 * Behind the gateway (nginx), the visitor's real address arrives in the
 * X-Forwarded-For / X-Real-IP headers; the direct connection is the gateway's.
 */
import "server-only";
import { headers } from "next/headers";

export async function requestInfo(): Promise<{ ip: string | null; userAgent: string | null }> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    ip: forwarded || h.get("x-real-ip") || null,
    userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
  };
}
