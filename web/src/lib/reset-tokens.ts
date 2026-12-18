/**
 * reset-tokens.ts: the one-time links behind "Forgot password".
 *
 * Used by requestPasswordReset and completePasswordReset (app/actions/auth.ts).
 *
 * A link carries a random 256-bit token. The database stores only its SHA-256
 * hash (like session tokens), so a database leak exposes no working links.
 * Rules: valid 30 minutes, works once, at most 3 links per account per hour,
 * and asking for a new link cancels the older ones.
 */
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { sql } from "./db";

const LINK_MINUTES = 30;
const MAX_LINKS_PER_HOUR = 3;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Make a reset token for this user. Returns the token (to put in the emailed
 * link), or null if the user already asked for too many links this hour.
 */
export async function createResetToken(userId: string): Promise<string | null> {
  const [{ recent }] = await sql`
    SELECT count(*)::int AS recent FROM password_resets
    WHERE user_id = ${userId} AND created_at > now() - interval '1 hour'`;
  if (recent >= MAX_LINKS_PER_HOUR) return null;

  const token = randomBytes(32).toString("base64url");
  await sql.begin(async (tx) => {
    // Only the newest link works: cancel any older unused ones.
    await tx`UPDATE password_resets SET used_at = now() WHERE user_id = ${userId} AND used_at IS NULL`;
    await tx`
      INSERT INTO password_resets (user_id, token_hash, expires_at)
      VALUES (${userId}, ${hashToken(token)}, now() + make_interval(mins => ${LINK_MINUTES}))`;
  });
  return token;
}

/** True if the token is unused and unexpired. Does not use it up (the form page calls this to decide what to show). */
export async function resetTokenIsValid(token: string): Promise<boolean> {
  const [row] = await sql`
    SELECT 1 FROM password_resets
    WHERE token_hash = ${hashToken(token)} AND used_at IS NULL AND expires_at > now()`;
  return Boolean(row);
}

/**
 * Use the token up and return its user id, or null if it isn't valid.
 * "AND used_at IS NULL" in the UPDATE makes this safe if the form is sent twice
 * at once: only one of the two can succeed.
 */
export async function consumeResetToken(token: string): Promise<string | null> {
  const [row] = await sql`
    UPDATE password_resets SET used_at = now()
    WHERE token_hash = ${hashToken(token)} AND used_at IS NULL AND expires_at > now()
    RETURNING user_id`;
  return row ? String(row.user_id) : null;
}
