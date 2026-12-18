"use client";
/**
 * account-forms.tsx: the sign-up, login and password-reset forms.
 *
 * These are Client Components ("use client") because they use useActionState,
 * which runs in the browser: it submits the form to a Server Action, shows
 * "Please wait…" while it runs, and displays the error the action returns.
 * The actions themselves (app/actions/auth.ts) still run only on the server.
 *
 * Styling is still plain: the chosen design (Daylight Analyst, light/dark)
 * is applied in the Phase 3 frontend without changing how these work.
 */
import Link from "next/link";
import { useActionState } from "react";
import {
  completePasswordReset,
  login,
  requestPasswordReset,
  signup,
  type FormState,
} from "@/app/actions/auth";

const input = "w-full rounded border border-gray-400 px-3 py-2";
const button = "w-full rounded bg-gray-900 px-3 py-2 text-white disabled:opacity-50";

function ErrorMessage({ state }: { state: FormState }) {
  // role="alert": screen readers announce the error as soon as it appears.
  return state?.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p> : null;
}

function EmailField({ defaultValue }: { defaultValue?: string }) {
  return (
    <label className="block space-y-1">
      <span>Email</span>
      {/* type="email" + autoComplete: phones show the @ keyboard and can autofill. */}
      <input name="email" type="email" autoComplete="email" required maxLength={254}
             defaultValue={defaultValue} className={input} />
    </label>
  );
}

function NewPasswordField({ label = "Password" }: { label?: string }) {
  return (
    <label className="block space-y-1">
      <span>{label}</span>
      {/* new-password tells password managers to offer a strong generated password. */}
      <input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128}
             className={input} />
      <span className="text-sm text-gray-600">At least 8 characters, with a letter and a number.</span>
    </label>
  );
}

export function SignupForm() {
  const [state, action, pending] = useActionState(signup, undefined);
  return (
    <form action={action} className="space-y-4">
      <EmailField defaultValue={state?.email} />
      <label className="block space-y-1">
        <span>Phone number</span>
        <input name="phone" type="tel" inputMode="tel" autoComplete="tel" required
               placeholder="0712 345 678" defaultValue={state?.phone} className={input} />
        <span className="text-sm text-gray-600">For M-Pesa payments. You log in with your email.</span>
      </label>
      <NewPasswordField />
      <label className="flex items-start gap-2">
        <input type="checkbox" name="age" required className="mt-1" />
        <span>I am 18 or older and agree to the Terms and Privacy Policy.</span>
      </label>
      <ErrorMessage state={state} />
      <button disabled={pending} className={button}>{pending ? "Please wait…" : "Create account and start free trial"}</button>
      <p className="text-sm">Already have an account? <Link href="/login" className="underline">Log in</Link></p>
    </form>
  );
}

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <EmailField defaultValue={state?.email} />
      <label className="block space-y-1">
        <span>Password</span>
        <input name="password" type="password" autoComplete="current-password" required className={input} />
      </label>
      {/* Ticked: stay logged in for 30 days. Unticked: until the browser closes (at most 12 hours). */}
      <label className="flex items-center gap-2">
        <input type="checkbox" name="remember" defaultChecked />
        <span>Remember me for 30 days</span>
      </label>
      <ErrorMessage state={state} />
      <button disabled={pending} className={button}>{pending ? "Please wait…" : "Log in"}</button>
      <p className="flex justify-between text-sm">
        <Link href="/reset" className="underline">Forgot password?</Link>
        <Link href="/signup" className="underline">Create an account</Link>
      </p>
    </form>
  );
}

export function ResetRequestForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, undefined);
  if (state?.sent) {
    // Same message whether or not the email has an account (see requestPasswordReset).
    return (
      <p role="status">
        If {state.email} has a Scoreline account, we&apos;ve sent it a link to choose a new password.
        The link works for 30 minutes.
      </p>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <EmailField defaultValue={state?.email} />
      <ErrorMessage state={state} />
      <button disabled={pending} className={button}>{pending ? "Please wait…" : "Email me a reset link"}</button>
    </form>
  );
}

export function NewPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(completePasswordReset, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <NewPasswordField label="New password" />
      <label className="block space-y-1">
        <span>Confirm new password</span>
        <input name="confirm" type="password" autoComplete="new-password" required minLength={8} className={input} />
      </label>
      <ErrorMessage state={state} />
      <button disabled={pending} className={button}>{pending ? "Please wait…" : "Set new password"}</button>
    </form>
  );
}
