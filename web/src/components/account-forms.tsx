"use client";
/**
 * account-forms.tsx: the sign-up, login and password-reset forms.
 *
 * These are Client Components ("use client") because they use useActionState,
 * which runs in the browser: it submits the form to a Server Action, shows
 * "Please wait…" while it runs, and displays the error the action returns.
 * The actions themselves (app/actions/auth.ts) still run only on the server.
 *
 * Styling is deliberately plain: the visual design is chosen later (Phase 3)
 * and will restyle these without changing how they work.
 */
import Link from "next/link";
import { useActionState } from "react";
import {
  completeReset,
  completeSignup,
  login,
  requestResetCode,
  requestSignupCode,
  type FormState,
} from "@/app/actions/auth";

const input = "w-full rounded border border-gray-400 px-3 py-2";
const button = "w-full rounded bg-gray-900 px-3 py-2 text-white disabled:opacity-50";

function ErrorMessage({ state }: { state: FormState }) {
  // role="alert": screen readers announce the error as soon as it appears.
  return state?.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p> : null;
}

function PhoneField({ defaultValue }: { defaultValue?: string }) {
  return (
    <label className="block space-y-1">
      <span>Phone number</span>
      {/* type="tel" + autoComplete: phones show the number pad and can autofill. */}
      <input name="phone" type="tel" inputMode="tel" autoComplete="tel" required
             placeholder="0712 345 678" defaultValue={defaultValue} className={input} />
    </label>
  );
}

function NewPasswordFields() {
  return (
    <>
      <label className="block space-y-1">
        <span>New password</span>
        <input name="password" type="password" autoComplete="new-password" required minLength={8} className={input} />
        <span className="text-sm text-gray-600">At least 8 characters, with a letter and a number.</span>
      </label>
      <label className="block space-y-1">
        <span>Confirm password</span>
        <input name="confirm" type="password" autoComplete="new-password" required minLength={8} className={input} />
      </label>
    </>
  );
}

function CodeField() {
  return (
    <label className="block space-y-1">
      <span>6-digit code from the SMS</span>
      {/* one-time-code lets phones offer the code from the SMS automatically. */}
      <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6}
             required className={input} />
    </label>
  );
}

export function SignupForm() {
  const [state, action, pending] = useActionState(requestSignupCode, undefined);
  return (
    <form action={action} className="space-y-4">
      <PhoneField defaultValue={state?.phone} />
      <ErrorMessage state={state} />
      <button disabled={pending} className={button}>{pending ? "Please wait…" : "Send me a code"}</button>
      <p className="text-sm">Already have an account? <Link href="/login" className="underline">Log in</Link></p>
    </form>
  );
}

export function SignupVerifyForm({ phone }: { phone: string }) {
  const [state, action, pending] = useActionState(completeSignup, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="phone" value={phone} />
      <CodeField />
      <NewPasswordFields />
      <label className="flex items-start gap-2">
        <input type="checkbox" name="age" required className="mt-1" />
        <span>I am 18 or older.</span>
      </label>
      <ErrorMessage state={state} />
      <button disabled={pending} className={button}>{pending ? "Please wait…" : "Create account and start free trial"}</button>
    </form>
  );
}

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <PhoneField defaultValue={state?.phone} />
      <label className="block space-y-1">
        <span>Password</span>
        <input name="password" type="password" autoComplete="current-password" required className={input} />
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

export function ResetForm() {
  const [state, action, pending] = useActionState(requestResetCode, undefined);
  return (
    <form action={action} className="space-y-4">
      <PhoneField defaultValue={state?.phone} />
      <ErrorMessage state={state} />
      <button disabled={pending} className={button}>{pending ? "Please wait…" : "Send me a code"}</button>
    </form>
  );
}

export function ResetVerifyForm({ phone }: { phone: string }) {
  const [state, action, pending] = useActionState(completeReset, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="phone" value={phone} />
      <CodeField />
      <NewPasswordFields />
      <ErrorMessage state={state} />
      <button disabled={pending} className={button}>{pending ? "Please wait…" : "Set new password"}</button>
    </form>
  );
}
