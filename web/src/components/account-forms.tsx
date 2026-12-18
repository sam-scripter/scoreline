"use client";
/**
 * account-forms.tsx: the sign-up, login and password-reset forms.
 *
 * These are Client Components ("use client") because they use useActionState,
 * which runs in the browser: it submits the form to a Server Action, shows
 * "Please wait…" while it runs, and displays the error the action returns.
 * The actions themselves (app/actions/auth.ts) still run only on the server.
 *
 * Styled with the shared classes from bits.tsx (the Daylight / Stadium Glass design).
 */
import Link from "next/link";
import { useActionState, useId } from "react";
import { btn, field } from "./bits";
import {
  completePasswordReset,
  login,
  requestPasswordReset,
  signup,
  type FormState,
} from "@/app/actions/auth";

const input = field;
const button = `${btn} w-full`;
const labelCls = "flex flex-col gap-1.5";
const labelText = "text-sm font-semibold";
const hint = "text-[13px] text-muted";
const link = "font-semibold text-ink underline";

function ErrorMessage({ state }: { state: FormState }) {
  // role="alert": screen readers announce the error as soon as it appears.
  return state?.error ? <p role="alert" className="text-sm font-medium text-danger">{state.error}</p> : null;
}

function EmailField({ defaultValue }: { defaultValue?: string }) {
  return (
    <label className={labelCls}>
      <span className={labelText}>Email</span>
      {/* type="email" + autoComplete: phones show the @ keyboard and can autofill. */}
      <input name="email" type="email" autoComplete="email" required maxLength={254}
             defaultValue={defaultValue} className={input} />
    </label>
  );
}

/**
 * A field with a hint under it. The hint sits OUTSIDE the <label> and is linked
 * with aria-describedby: screen readers then read the label as the field's name
 * and the hint as extra help, instead of reading the hint as part of the name.
 */
function HintedField({ label, hintText, children }: { label: string; hintText: string; children: (hintId: string) => React.ReactNode }) {
  const id = useId(); // unique per field, the same on server and browser
  return (
    <div className={labelCls}>
      <label className={labelCls}><span className={labelText}>{label}</span>{children(id)}</label>
      <span id={id} className={hint}>{hintText}</span>
    </div>
  );
}

function NewPasswordField({ label = "Password" }: { label?: string }) {
  return (
    <HintedField label={label} hintText="At least 8 characters, with a letter and a number.">
      {(hintId) => (
        // new-password tells password managers to offer a strong generated password.
        <input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128}
               aria-describedby={hintId} className={input} />
      )}
    </HintedField>
  );
}

export function SignupForm() {
  const [state, action, pending] = useActionState(signup, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <EmailField defaultValue={state?.email} />
      <HintedField label="Phone number" hintText="For M-Pesa payments. You log in with your email.">
        {(hintId) => (
          <input name="phone" type="tel" inputMode="tel" autoComplete="tel" required aria-describedby={hintId}
                 placeholder="0712 345 678" defaultValue={state?.phone} className={input} />
        )}
      </HintedField>
      <NewPasswordField />
      <label className="flex items-start gap-2.5 text-sm leading-snug">
        <input type="checkbox" name="age" required className="mt-0.5 size-5 shrink-0 accent-[var(--accent-ink)]" />
        <span>I am 18 or older and agree to the Terms and Privacy Policy.</span>
      </label>
      <ErrorMessage state={state} />
      <button disabled={pending} className={button}>{pending ? "Please wait…" : "Create account and start free trial"}</button>
      <p className="text-center text-sm text-muted">Already have an account? <Link href="/login" className={link}>Log in</Link></p>
    </form>
  );
}

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <EmailField defaultValue={state?.email} />
      <label className={labelCls}>
        <span className={labelText}>Password</span>
        <input name="password" type="password" autoComplete="current-password" required className={input} />
      </label>
      {/* Ticked: stay logged in for 30 days. Unticked: until the browser closes (at most 12 hours). */}
      <label className="flex items-start gap-2.5 text-sm leading-snug">
        <input type="checkbox" name="remember" defaultChecked className="mt-0.5 size-5 shrink-0 accent-[var(--accent-ink)]" />
        <span>Remember me for 30 days<br /><span className={hint}>Untick on a shared phone or computer.</span></span>
      </label>
      <ErrorMessage state={state} />
      <button disabled={pending} className={button}>{pending ? "Please wait…" : "Log in"}</button>
      <p className="flex justify-between text-sm">
        <Link href="/reset" className={link}>Forgot password?</Link>
        <Link href="/signup" className={link}>Start a free trial</Link>
      </p>
    </form>
  );
}

export function ResetRequestForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, undefined);
  if (state?.sent) {
    // Same message whether or not the email has an account (see requestPasswordReset).
    return (
      <p role="status" className="leading-relaxed">
        If {state.email} has a Scoreline account, we&apos;ve sent it a link to choose a new password.
        The link works for 30 minutes.
      </p>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      <EmailField defaultValue={state?.email} />
      <ErrorMessage state={state} />
      <button disabled={pending} className={button}>{pending ? "Please wait…" : "Email me a reset link"}</button>
    </form>
  );
}

export function NewPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(completePasswordReset, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <NewPasswordField label="New password" />
      <label className={labelCls}>
        <span className={labelText}>Confirm new password</span>
        <input name="confirm" type="password" autoComplete="new-password" required minLength={8} className={input} />
      </label>
      <ErrorMessage state={state} />
      <button disabled={pending} className={button}>{pending ? "Please wait…" : "Set new password"}</button>
    </form>
  );
}
