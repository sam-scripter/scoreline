/**
 * phone.ts: Kenyan mobile numbers.
 *
 * People type numbers in many forms: 0712 345 678, 712345678, 254712345678,
 * +254 712 345 678. We store ONE form, E.164 (+254712345678), so the same
 * person always maps to the same account and the same free trial.
 */

/** Normalise a Kenyan mobile number (07.. or 01..) to +254XXXXXXXXX, or null if it isn't one. */
export function normalizeKenyanPhone(input: string): string | null {
  const compact = input.replace(/[\s\-().]/g, "");
  // Optional prefix (+254, 254 or 0), then 9 digits starting with 7 or 1.
  const match = compact.match(/^(?:\+?254|0)?([71]\d{8})$/);
  return match ? `+254${match[1]}` : null;
}

/** For display: +254712345678 -> +254 712 *** 678 */
export function maskPhone(phone: string): string {
  return `${phone.slice(0, 4)} ${phone.slice(4, 7)} *** ${phone.slice(-3)}`;
}
