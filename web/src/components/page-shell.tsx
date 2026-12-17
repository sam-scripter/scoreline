/**
 * page-shell.tsx: the plain frame around account pages until the real design (Phase 3).
 */
import Link from "next/link";

export function PageShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-sm space-y-6 px-4 py-12">
      <Link href="/" className="text-sm font-semibold">Scoreline</Link>
      <h1 className="text-2xl font-bold">{title}</h1>
      {children}
    </main>
  );
}
