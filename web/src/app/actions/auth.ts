"use server";
/**
 * auth.ts: the Server Actions behind every account form.
 *
 * "use server" makes each exported function callable from a <form> in the
 * browser, while its code runs only on the server. Next.js also checks that
 * the request came from our own site (the Origin header), which protects these
 * actions from cross-site request forgery.
 *
 * Each action receives (previousState, formData) because the forms use
 * React's useActionState: whatever an action returns (an error message and
 * the values to refill) is handed back to the form to display.
 *
 * Logging in is by email + password. The phone number is collected at sign-up
 * (for M-Pesa later, and for phone login once SMS is set up) but not used to log in.
 *
 * Note: redirect() works by throwing a special error, so it must never be
 * called inside a try/catch, or the catch would swallow the redirect.
 */
import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { normalizeEmail } from "@/lib/email";
import { sendMail } from "@/lib/mail";
import { getDummyHash, hashPassword, passwordProblem, verifyPassword } from "@/lib/password";
import { normalizeKenyanPhone } from "@/lib/phone";
import { requestInfo } from "@/lib/request-info";
import { consumeResetToken, createResetToken } from "@/lib/reset-tokens";
import { createSession, destroyAllSessions, destroySession } from "@/lib/session";

/** What a form gets back: an error to show, and the typed values to refill (never the password). */
export type FormState = { error?: string; email?: string; phone?: string; sent?: boolean } | undefined;

const TRIAL_DAYS = 7;
const MAX_FAILED_LOGINS = 10; // per email address, per 15 minutes

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const ticked = (form: FormData, name: string) => form.get(name) === "on"; // how HTML sends a ticked checkbox

/** Only allow redirects to our own pages (a "next" of //evil.com would leave the site). */
function safeNext(next: string): string {
  return next.startsWith("/") && !next.startsWith("//") ? next : "/account";
}

// ---------------------------------------------------------------------------
// Sign up: email + phone + password + 18+ -> account, 7-day trial, logged in
// ---------------------------------------------------------------------------
export async function signup(_prev: FormState, form: FormData): Promise<FormState> {
  const rawEmail = field(form, "email");
  const rawPhone = field(form, "phone");
  const keep = { email: rawEmail, phone: rawPhone }; // refill the form after an error
  const email = normalizeEmail(rawEmail);
  const phone = normalizeKenyanPhone(rawPhone);
  const password = String(form.get("password") ?? "");

  if (!email) return { ...keep, error: "Enter a valid email address." };
  if (!phone) return { ...keep, error: "Enter a Kenyan mobile number, e.g. 0712 345 678." };
  const problem = passwordProblem(password);
  if (problem) return { ...keep, error: problem };
  if (!ticked(form, "age")) return { ...keep, error: "You must be 18 or older to use Scoreline." };

  const passwordHash = await hashPassword(password);
  // One transaction: the account and its trial are created together or not at all.
  const result = await sql.begin(async (tx) => {
    // Free trials are once per person. We can't verify either yet, so we check
    // both: an email or a phone number that already has an account can't start
    // another trial. (Not watertight; once SMS or email checks exist, it will be.)
    const [taken] = await tx`
      SELECT (lower(email) = ${email}) AS email_taken FROM users
      WHERE lower(email) = ${email} OR phone = ${phone} LIMIT 1`;
    if (taken) return { taken: taken.email_taken ? "email" : "phone" } as const;

    const [user] = await tx`
      INSERT INTO users (email, phone, password_hash, age_confirmed_at)
      VALUES (${email}, ${phone}, ${passwordHash}, now())
      RETURNING id`;
    // The free trial: 7 days of Premium.
    await tx`
      INSERT INTO subscriptions (user_id, plan_code, status, access_until)
      VALUES (${user.id}, 'premium', 'trialing', now() + make_interval(days => ${TRIAL_DAYS}))`;
    return { userId: String(user.id) } as const;
  }).catch((err) => {
    // Two sign-ups with the same email at the same moment: the unique index
    // stops the second one (Postgres error 23505 = unique violation).
    if (err?.code === "23505") return { taken: "email" } as const;
    throw err;
  });

  if ("taken" in result) {
    return {
      ...keep,
      error: result.taken === "email"
        ? "This email already has an account. Log in instead."
        : "This phone number already has an account. Log in with that account's email.",
    };
  }

  // A new account stays logged in on this device: they just chose to sign up here.
  await createSession(result.userId, true);
  redirect("/account");
}

// ---------------------------------------------------------------------------
// Log in / log out
// ---------------------------------------------------------------------------
export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  const rawEmail = field(form, "email");
  const email = normalizeEmail(rawEmail);
  const password = String(form.get("password") ?? "");
  const next = safeNext(field(form, "next"));
  // Same message for "no such account" and "wrong password", so the form can't
  // be used to find out which emails have accounts.
  const generic = { error: "Wrong email or password.", email: rawEmail };
  if (!email) return generic;

  // Slow down password guessing: too many failures for this email = wait.
  const [{ failures }] = await sql`
    SELECT count(*)::int AS failures FROM login_attempts
    WHERE email = ${email} AND NOT succeeded AND created_at > now() - interval '15 minutes'`;
  if (failures >= MAX_FAILED_LOGINS) {
    return { error: "Too many failed attempts. Please wait 15 minutes or reset your password.", email: rawEmail };
  }

  const [user] = await sql`SELECT id, password_hash FROM users WHERE lower(email) = ${email}`;
  // Always run a password check, even for unknown emails (see getDummyHash).
  const ok = await verifyPassword(password, user?.password_hash ?? (await getDummyHash()));
  const { ip } = await requestInfo();
  await sql`INSERT INTO login_attempts (email, ip, succeeded) VALUES (${email}, ${ip}, ${Boolean(user && ok)})`;
  if (!user || !ok) return generic;

  await createSession(String(user.id), ticked(form, "remember"));
  redirect(next);
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect("/");
}

// ---------------------------------------------------------------------------
// Forgot password: email -> emailed link -> new password
// ---------------------------------------------------------------------------
export async function requestPasswordReset(_prev: FormState, form: FormData): Promise<FormState> {
  const rawEmail = field(form, "email");
  const email = normalizeEmail(rawEmail);
  if (!email) return { error: "Enter a valid email address.", email: rawEmail };

  // Only email addresses that have an account, but show the same "check your
  // email" message either way, so this form can't reveal who has an account.
  const [user] = await sql`SELECT id FROM users WHERE lower(email) = ${email}`;
  if (user) {
    const token = await createResetToken(String(user.id));
    if (token) {
      const link = `${process.env.APP_URL ?? "http://localhost:3000"}/reset/new?token=${token}`;
      await sendMail(email, "Reset your Scoreline password",
        `Someone asked to reset the password for this Scoreline account.\n` +
        `To choose a new password, open this link within 30 minutes:\n${link}\n` +
        `If it wasn't you, ignore this email; your password stays the same.`);
    }
    // No token = too many links this hour. Say nothing different (see above).
  }
  return { sent: true, email: rawEmail };
}

export async function completePasswordReset(_prev: FormState, form: FormData): Promise<FormState> {
  const token = field(form, "token");
  const password = String(form.get("password") ?? "");
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  if (password !== String(form.get("confirm") ?? "")) return { error: "The passwords don't match." };

  const userId = await consumeResetToken(token);
  if (!userId) return { error: "This link has expired or was already used. Ask for a new one." };

  await sql`UPDATE users SET password_hash = ${await hashPassword(password)} WHERE id = ${userId}`;
  // A reset may mean someone else knew the old password: log out everywhere.
  await destroyAllSessions(userId);
  await createSession(userId, false);
  redirect("/account");
}
