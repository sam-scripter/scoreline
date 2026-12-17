/**
 * sms.ts: sending text messages, behind one function so the provider can change.
 *
 * SMS_PROVIDER (in .env) chooses who sends them:
 *   console  (default) prints the message to the server log instead of sending it.
 *            For development and testing: read codes with `docker logs scoreline_web`.
 * A real provider (e.g. Africa's Talking) is added here as another case, with
 * its API keys in .env; nothing else in the app changes.
 */
import "server-only";

export async function sendSms(to: string, message: string): Promise<void> {
  const provider = process.env.SMS_PROVIDER ?? "console";
  switch (provider) {
    case "console":
      console.log(`[sms:console] to ${to}: ${message}`);
      return;
    default:
      throw new Error(`Unknown SMS_PROVIDER "${provider}"`);
  }
}
