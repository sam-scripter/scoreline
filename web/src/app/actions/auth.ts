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
 * Note: redirect() works by throwing a special error, so it must never be
 * called inside a try/catch, or the catch would swallow the redirect.
 */
import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { checkCode, issueCode } from "@/lib/otp";
import { getDummyHash, hashPassword, passwordProblem, verifyPassword } from "@/lib/password";
import { normalizeKenyanPhone } from "@/lib/phone";
import { requestInfo } from "@/lib/request-info";
import { createSession, destroyAllSessions, destroySession } from "@/lib/session";

export type FormState = { error?: string; phone?: string } | undefined;

const TRIAL_DAYS = 7;
const MAX_FAILED_LOGINS = 10; // per phone number, per 15 minutes

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

/** Only allow redirects to our own pages (a "next" of //evil.com would leave the site). */
function safeNext(next: string): string {
  return next.startsWith("/") && !next.startsWith("//") ? next : "/account";
}

// ---------------------------------------------------------------------------
// Sign-up, step 1: phone number -> SMS code
// ---------------------------------------------------------------------------
export async function requestSignupCode(_prev: FormState, form: FormData): Promise<FormState> {
  const raw = field(form, "phone");
  const phone = normalizeKenyanPhone(raw);
  if (!phone) return { error: "Enter a Kenyan mobile number, e.g. 0712 345 678.", phone: raw };

  const [existing] = await sql`SELECT 1 FROM users WHERE phone = ${phone}`;
  if (existing) return { error: "This number already has an account. Log in instead.", phone: raw };

  const limitError = await issueCode(phone, "signup");
  if (limitError) return { error: limitError, phone: raw };

  redirect(`/signup/verify?phone=${encodeURIComponent(phone)}`);
}

// ---------------------------------------------------------------------------
// Sign-up, step 2: code + password + 18+ -> account, free trial, logged in
// ---------------------------------------------------------------------------
export async function completeSignup(_prev: FormState, form: FormData): Promise<FormState> {
  const phone = normalizeKenyanPhone(field(form, "phone"));
  const code = field(form, "code");
  const password = String(form.get("password") ?? "");
  if (!phone) return { error: "Something went wrong. Please start again." };
  if (form.get("age") !== "on") return { error: "You must be 18 or older to use Scoreline." };
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  if (password !== String(form.get("confirm") ?? "")) return { error: "The passwords don't match." };

  if (!(await checkCode(phone, "signup", code))) {
    return { error: "That code is wrong or has expired. Check the SMS, or request a new code." };
  }

  const passwordHash = await hashPassword(password);
  // One transaction: the account and its trial are created together or not at all.
  const userId = await sql.begin(async (tx) => {
    // ON CONFLICT DO NOTHING: if the same number signed up a moment ago in
    // another tab, don't create a second account or a second trial.
    const [user] = await tx`
      INSERT INTO users (phone, password_hash, phone_verified_at, age_confirmed_at)
      VALUES (${phone}, ${passwordHash}, now(), now())
      ON CONFLICT (phone) DO NOTHING
      RETURNING id`;
    if (!user) return null;
    // The free trial: 7 days of Premium, once per phone number (users.phone is unique).
    await tx`
      INSERT INTO subscriptions (user_id, plan_code, status, access_until)
      VALUES (${user.id}, 'premium', 'trialing', now() + make_interval(days => ${TRIAL_DAYS}))`;
    return user.id as string;
  });
  if (!userId) return { error: "This number already has an account. Log in instead." };

  await createSession(userId);
  redirect("/account");
}

// ---------------------------------------------------------------------------
// Log in / log out
// ---------------------------------------------------------------------------
export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  const raw = field(form, "phone");
  const phone = normalizeKenyanPhone(raw);
  const password = String(form.get("password") ?? "");
  const next = safeNext(field(form, "next"));
  const generic = { error: "Wrong phone number or password.", phone: raw };
  if (!phone) return generic;

  // Slow down password guessing: too many failures for this number = wait.
  const [{ failures }] = await sql`
    SELECT count(*)::int AS failures FROM login_attempts
    WHERE phone = ${phone} AND NOT succeeded AND created_at > now() - interval '15 minutes'`;
  if (failures >= MAX_FAILED_LOGINS) {
    return { error: "Too many failed attempts. Please wait 15 minutes or reset your password.", phone: raw };
  }

  const [user] = await sql`SELECT id, password_hash FROM users WHERE phone = ${phone}`;
  // Always run a password check, even for unknown numbers (see getDummyHash).
  const ok = await verifyPassword(password, user?.password_hash ?? (await getDummyHash()));
  const { ip } = await requestInfo();
  await sql`INSERT INTO login_attempts (phone, ip, succeeded) VALUES (${phone}, ${ip}, ${Boolean(user && ok)})`;
  if (!user || !ok) return generic;

  await createSession(user.id);
  redirect(next);
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect("/");
}

// ---------------------------------------------------------------------------
// Password reset: phone -> SMS code -> new password
// ---------------------------------------------------------------------------
export async function requestResetCode(_prev: FormState, form: FormData): Promise<FormState> {
  const raw = field(form, "phone");
  const phone = normalizeKenyanPhone(raw);
  if (!phone) return { error: "Enter a Kenyan mobile number, e.g. 0712 345 678.", phone: raw };

  // Only text numbers that have an account, but go to the next step either way,
  // so this form can't be used to find out which numbers are registered.
  const [user] = await sql`SELECT 1 FROM users WHERE phone = ${phone}`;
  if (user) {
    const limitError = await issueCode(phone, "reset");
    if (limitError) return { error: limitError, phone: raw };
  }
  redirect(`/reset/verify?phone=${encodeURIComponent(phone)}`);
}

export async function completeReset(_prev: FormState, form: FormData): Promise<FormState> {
  const phone = normalizeKenyanPhone(field(form, "phone"));
  const code = field(form, "code");
  const password = String(form.get("password") ?? "");
  if (!phone) return { error: "Something went wrong. Please start again." };
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  if (password !== String(form.get("confirm") ?? "")) return { error: "The passwords don't match." };

  if (!(await checkCode(phone, "reset", code))) {
    return { error: "That code is wrong or has expired. Check the SMS, or request a new code." };
  }
  const [user] = await sql`
    UPDATE users SET password_hash = ${await hashPassword(password)}
    WHERE phone = ${phone} RETURNING id`;
  if (!user) return { error: "Something went wrong. Please start again." };

  // A reset may mean someone else knew the old password: log out everywhere.
  await destroyAllSessions(user.id);
  await createSession(user.id);
  redirect("/account");
}
