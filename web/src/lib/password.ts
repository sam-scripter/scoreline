/**
 * password.ts: hashing and checking passwords.
 *
 * Uses scrypt, built into Node.js: no extra packages and nothing native to
 * compile for the ARM server. scrypt is deliberately slow and memory-hungry,
 * so even if the database leaked, guessing passwords from the hashes would be
 * very expensive. Each password gets its own random salt, so two users with
 * the same password still get different hashes.
 */
import "server-only";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";

// Cost settings (the OWASP-recommended minimum for scrypt is N=2^17 with r=8;
// 2^15 keeps a login near 100 ms on the small ARM server). Stored in each hash,
// so they can be raised later without breaking existing passwords.
const N = 2 ** 15;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;
const MAX_MEMORY = 64 * 1024 * 1024; // scrypt needs about 128 * N * R bytes = 32 MB

function scrypt(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCallback(password, salt, KEY_LENGTH, { N: n, r, p, maxmem: MAX_MEMORY }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}

/** Returns "scrypt$N$r$p$salt$hash", the only thing we store. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, N, R, P);
  return ["scrypt", N, R, P, salt.toString("base64"), key.toString("base64")].join("$");
}

/** True if the password matches the stored hash. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, hash] = stored.split("$");
  if (scheme !== "scrypt") return false;
  const expected = Buffer.from(hash, "base64");
  const actual = await scrypt(password, Buffer.from(salt, "base64"), Number(n), Number(r), Number(p));
  // timingSafeEqual takes the same time whether the first or last byte differs,
  // so response times leak nothing about the hash.
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * A hash of a random password. Login checks the password against it when the
 * phone number is unknown, so "no such account" takes as long as "wrong
 * password" and response times don't reveal which numbers have accounts.
 * Created on first use, then reused.
 */
let dummyHash: Promise<string> | undefined;
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(16).toString("hex"));
  return dummyHash;
}

/** Explain what's wrong with a new password, or return null if it's acceptable. */
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return "Use at least 8 characters.";
  if (password.length > 128) return "Use at most 128 characters.";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return "Use at least one letter and one number.";
  return null;
}
