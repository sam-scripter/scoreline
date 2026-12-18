/**
 * auth-shell.tsx: the frame around sign-up, login and password pages:
 * logo and theme button on top, one frosted card in the middle.
 */
import Link from "next/link";
import { Logo } from "./bits";
import { ThemeToggle } from "./theme-controls";

export function AuthShell({ title, intro, children, wide = false }: { title: string; intro?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 pt-4 pb-10 sm:px-6 sm:pt-6">
      <header className="flex items-center gap-3 px-1"><Link href="/"><Logo /></Link><span className="ml-auto" /><ThemeToggle /></header>
      <main className={`glass mx-auto w-full rounded-[28px] p-6 sm:mt-6 sm:p-10 ${wide ? "max-w-[520px]" : "max-w-[460px]"}`}>
        <h1 className="font-display text-[32px] leading-tight font-bold">{title}</h1>
        {intro && <div className="mt-2 text-muted">{intro}</div>}
        <div className="mt-6">{children}</div>
      </main>
      <p className="text-center text-xs text-muted">18+ only · Probabilities, not guarantees</p>
    </div>
  );
}
