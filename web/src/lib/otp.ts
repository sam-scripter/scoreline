/**
 * otp.ts: one-time SMS codes for sign-up and password reset.
 *
 * Rules: 6 digits, valid 10 minutes, at most 5 wrong guesses, usable once,
 * at most 5 codes per phone per hour. Only the newest code counts: requesting
 * a new one makes the old one useless.
 *
 * Codes are stored hashed. A 6-digit code is easy to brute-force from a hash,
 * so the real protection is the short lifetime and the 5-guess limit; hashing
 * just keeps live codes out of database dumps and logs.
 */
import "server-only";
import { createHash, randomInt } from "node:crypto";
import { sql } from "./db";
import { sendSms } from "./sms";

export type OtpPurpose = "signup" | "reset";

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_HOUR = 5;

function hashCode(phone: string, purpose: OtpPurpose, code: string): string {
  return createHash("sha256").update(`${phone}:${purpose}:${code}`).digest("hex");
}

/** Create a code and text it. Returns an error message if the phone hit the hourly limit. */
export async function issueCode(phone: string, purpose: OtpPurpose): Promise<string | null> {
  const [{ recent }] = await sql`
    SELECT count(*)::int AS recent FROM otp_codes
    WHERE phone = ${phone} AND created_at > now() - interval '1 hour'`;
  if (recent >= MAX_CODES_PER_HOUR) {
    return "Too many codes requested for this number. Please try again in an hour.";
  }

  // randomInt uses the operating system's secure random source (Math.random is not secure).
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  await sql`
    INSERT INTO otp_codes (phone, purpose, code_hash, expires_at)
    VALUES (${phone}, ${purpose}, ${hashCode(phone, purpose, code)},
            now() + make_interval(mins => ${CODE_MINUTES}))`;

  await sendSms(phone, `Your Scoreline code is ${code}. It expires in ${CODE_MINUTES} minutes. Never share it.`);
  return null;
}

/** True if `code` is the newest unused, unexpired code for this phone and purpose. Uses it up. */
export async function checkCode(phone: string, purpose: OtpPurpose, code: string): Promise<boolean> {
  const [row] = await sql`
    SELECT id, code_hash, attempts FROM otp_codes
    WHERE phone = ${phone} AND purpose = ${purpose}
      AND consumed_at IS NULL AND expires_at > now()
    ORDER BY created_at DESC LIMIT 1`;
  if (!row || row.attempts >= MAX_ATTEMPTS) return false;

  if (row.code_hash !== hashCode(phone, purpose, code)) {
    await sql`UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ${row.id}`;
    return false;
  }

  // Mark it used. "AND consumed_at IS NULL" makes this safe if the form is
  // submitted twice at once: only one of the two updates can succeed.
  const used = await sql`
    UPDATE otp_codes SET consumed_at = now()
    WHERE id = ${row.id} AND consumed_at IS NULL RETURNING id`;
  return used.length === 1;
}
