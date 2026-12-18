/**
 * mail.ts: sending emails, behind one function so the provider can change.
 * Used for password-reset links now, and email verification later.
 *
 * MAIL_PROVIDER (in .env) chooses who sends them:
 *   console  (default) prints the email to the server log instead of sending it.
 *            Until a real provider is set up, read reset links with:
 *              docker logs scoreline_web 2>&1 | grep mail:console
 *            and pass them on to the person by hand.
 * A real provider (SMTP, Resend, Brevo...) is added here as another case, with
 * its keys in .env; nothing else in the app changes. This mirrors sms.ts.
 */
import "server-only";

export async function sendMail(to: string, subject: string, text: string): Promise<void> {
  const provider = process.env.MAIL_PROVIDER ?? "console";
  switch (provider) {
    case "console":
      console.log(`[mail:console] to ${to} | ${subject} | ${text.replace(/\n/g, " ")}`);
      return;
    default:
      throw new Error(`Unknown MAIL_PROVIDER "${provider}"`);
  }
}
