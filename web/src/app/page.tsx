// Temporary home page. Replaced by the real landing page in Phase 3.
// A Server Component (the default in the App Router): rendered on the server.
import Link from "next/link";
import { getCurrentUser } from "@/lib/session";

export default async function Home() {
  const user = await getCurrentUser();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-5xl font-bold tracking-tight">Scoreline</h1>
      <p className="max-w-md text-lg text-gray-500">
        Football match probabilities from a statistical model. Coming soon.
      </p>
      <nav className="flex gap-4">
        {user ? (
          <Link href="/account" className="underline">Your account</Link>
        ) : (
          <>
            <Link href="/signup" className="underline">Start free trial</Link>
            <Link href="/login" className="underline">Log in</Link>
          </>
        )}
      </nav>
    </main>
  );
}
