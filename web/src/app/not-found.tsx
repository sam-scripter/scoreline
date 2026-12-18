// The page for any address that doesn't exist (and for notFound() calls).
import Link from "next/link";
import { btn } from "@/components/bits";
import { AuthShell } from "@/components/auth-shell";

export default function NotFound() {
  return (
    <AuthShell title="Page not found" intro="That page doesn’t exist, or the match is no longer listed.">
      <Link href="/matches" className={`${btn} w-full`}>Back to matches</Link>
    </AuthShell>
  );
}
